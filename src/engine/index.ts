import * as actual from '@actual-app/api';

import { CATEGORIES, INCOME_CATEGORY } from '../parser/vocabulary';
import { idToTime, readMeta, timeToId, writeMeta } from './meta';
import type { Account, Log, LogDraft, NewAccountInput } from './types';

export type { Account, Log, LogDraft, NewAccountInput } from './types';

const BUDGET_NAME = 'My budget';
const HISTORY_DAYS = 400;

export class OpenElsewhereError extends Error {}

type Row = {
  id: string;
  account: string;
  amount: number;
  notes: string | null;
  date: string;
  imported_id: string | null;
  transfer_id: string | null;
  category: string | null;
  sort_order: number | null;
  'payee.name': string | null;
  'payee.transfer_acct': string | null;
};

let currentBudget: string | null = null;
let categoryIds = new Map<string, string>();
let categoryNames = new Map<string, string>();
let incomeIds = new Set<string>();
let transferPayees = new Map<string, string>();

/** Two tabs cannot hold the same database, so the second one says so instead of failing. */
async function takeLock() {
  if (!navigator.locks) return;
  const isOurs = await new Promise<boolean>(resolve => {
    void navigator.locks.request('budget-open', { ifAvailable: true }, lock => {
      resolve(lock !== null);
      // Held for as long as this page is open.
      return lock ? new Promise(() => undefined) : undefined;
    });
  });
  if (!isOurs) throw new OpenElsewhereError();
}

async function createBudget({ send }: Engine) {
  await actual.runImport(BUDGET_NAME, async () => {
    const group = await actual.createCategoryGroup({ name: 'Spending' });
    for (const name of CATEGORIES) await actual.createCategory({ name, group_id: group });
  });
  await send('preferences/save', { id: 'numberFormat', value: 'comma-dot-in' });
  await send('preferences/save', { id: 'defaultCurrencyCode', value: 'INR' });
  const cash = await actual.createAccount({ name: 'Cash' }, 0);
  await actual.updateNote(`account-${cash}`, writeMeta(null, { type: 'cash', aliases: [] }));
}

type Engine = Awaited<ReturnType<typeof actual.init>>;

export async function start(dataDir = '/documents') {
  await takeLock();
  const engine = await actual.init({ dataDir });
  const budgets = await actual.getBudgets();
  // After a restore there are two. The last one opened is the one in use.
  const budget = budgets.find(b => b.id === remembered()) ?? budgets[0];
  if (budget?.id) await actual.loadBudget(budget.id);
  else await createBudget(engine);
  currentBudget = budget?.id ?? (await actual.getBudgets())[0]?.id ?? null;
  await refreshLookups();
  // Asks the browser not to clear the budget when space runs low.
  void navigator.storage?.persist?.();
}

const OPEN_BUDGET = 'open-budget';
const storage = () => (typeof localStorage === 'undefined' ? null : localStorage);
const remembered = () => storage()?.getItem(OPEN_BUDGET);

async function refreshLookups() {
  const [categories, payees] = await Promise.all([actual.getCategories(), actual.getPayees()]);
  const real = categories.filter(c => 'group_id' in c && c.group_id);
  categoryIds = new Map(real.map(c => [c.name, c.id]));
  categoryNames = new Map(real.map(c => [c.id, c.name]));
  incomeIds = new Set(real.filter(c => 'is_income' in c && c.is_income).map(c => c.id));
  transferPayees = new Map(payees.flatMap(p => (p.transfer_acct ? [[p.transfer_acct, p.id] as const] : [])));
}

export function listCategories(): string[] {
  return [...categoryIds.keys()].filter(name => !incomeIds.has(categoryIds.get(name)!));
}

export async function listAccounts(): Promise<Account[]> {
  const accounts = (await actual.getAccounts()).filter(a => !a.closed);
  return Promise.all(
    accounts.map(async a => {
      const [note, balance] = await Promise.all([readNote(a.id), actual.getAccountBalance(a.id)]);
      return { id: a.id, name: a.name, balance, ...readMeta(note, a.name) };
    }),
  );
}

async function readNote(accountId: string): Promise<string | null> {
  const found = await actual.getNote(`account-${accountId}`);
  return found?.note ?? null;
}

export async function addAccount({ name, type, bank }: NewAccountInput): Promise<string> {
  const id = await actual.createAccount({ name }, 0);
  await actual.updateNote(`account-${id}`, writeMeta(null, { type, bank, aliases: [] }));
  await refreshLookups();
  return id;
}

/** Only for accounts with nothing logged. Actual deletes those outright. */
export async function removeUnusedAccount(id: string) {
  await actual.closeAccount(id);
  await refreshLookups();
}

/** Remembers what the user calls an account. A phrase points to one account at a time. */
export async function setAliases(account: Account, aliases: string[]) {
  const note = await readNote(account.id);
  await actual.updateNote(
    `account-${account.id}`,
    writeMeta(note, { type: account.type, bank: account.bank, aliases: [...new Set(aliases)] }),
  );
}

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function listLogs(): Promise<Log[]> {
  const result = (await actual.aqlQuery(
    actual
      .q('transactions')
      .filter({ date: { $gte: daysAgo(HISTORY_DAYS) }, starting_balance_flag: false })
      .select([
        'id', 'account', 'amount', 'notes', 'date', 'imported_id', 'transfer_id', 'category', 'sort_order',
        'payee.name', 'payee.transfer_acct',
      ]),
  )) as { data: Row[] };

  return result.data
    // A transfer is two rows. The one that money left stands for both.
    .filter(r => !(r['payee.transfer_acct'] && r.amount > 0))
    .map(r => ({ order: r.sort_order ?? 0, log: toLog(r) }))
    .sort(
      (a, b) =>
        b.log.date.localeCompare(a.log.date) ||
        (b.log.time ?? '').localeCompare(a.log.time ?? '') ||
        b.order - a.order,
    )
    .map(({ log }) => log);
}

function toLog(r: Row): Log {
  const toAccountId = r['payee.transfer_acct'];
  const type = toAccountId ? 'transfer'
    : r.category && incomeIds.has(r.category) ? 'income'
    : r.amount > 0 ? 'refund'
    : 'expense';
  const payee = toAccountId ? null : r['payee.name'];
  return {
    id: r.id,
    type,
    item: r.notes ?? payee ?? '',
    payee,
    amount: Math.abs(r.amount),
    category: r.category ? (categoryNames.get(r.category) ?? null) : null,
    accountId: r.account,
    toAccountId,
    date: r.date,
    time: idToTime(r.imported_id),
  };
}

function toRow(d: LogDraft) {
  if (!Number.isInteger(d.amount) || d.amount <= 0) throw new Error('Amount must be more than zero.');
  if (d.type === 'transfer') {
    if (!d.toAccountId || d.toAccountId === d.accountId) throw new Error('Choose two different accounts.');
    const payee = transferPayees.get(d.toAccountId);
    if (!payee) throw new Error('That account cannot receive transfers.');
    return { amount: -d.amount, payee, notes: d.item, date: d.date };
  }
  const category = d.type === 'income' ? INCOME_CATEGORY : d.category;
  return {
    amount: d.type === 'expense' ? -d.amount : d.amount,
    notes: d.item,
    date: d.date,
    category: category ? categoryIds.get(category) : undefined,
  };
}

/** Saves the drafts and returns their ids, in the same order. */
export async function saveLogs(drafts: LogDraft[]): Promise<string[]> {
  // Checked first, so that a bad draft cannot leave half a sentence saved.
  const rows = drafts.map(d => ({
    accountId: d.accountId,
    imported_id: timeToId(d.time),
    row: { ...toRow(d), ...(d.payee && d.type !== 'transfer' ? { payee_name: d.payee } : {}) },
  }));
  for (const { accountId, imported_id, row } of rows) {
    await actual.addTransactions(accountId, [{ ...row, imported_id, cleared: true }], { runTransfers: true });
  }
  const saved = (await actual.aqlQuery(
    actual.q('transactions').filter({ imported_id: { $oneof: rows.map(r => r.imported_id) } }).select(['id', 'imported_id']),
  )) as { data: { id: string; imported_id: string }[] };
  const byKey = new Map(saved.data.map(r => [r.imported_id, r.id]));
  return rows.map(r => {
    const id = byKey.get(r.imported_id);
    if (!id) throw new Error('The entry was not saved.');
    return id;
  });
}

export async function removeLogs(ids: string[]) {
  for (const id of ids) await actual.deleteTransaction(id);
}

/** Saves the new version before removing the old, so a failure never loses an entry. */
export async function replaceLog(id: string, draft: LogDraft): Promise<string> {
  const [next] = await saveLogs([draft]);
  await removeLogs([id]);
  return next!;
}

/** A zip that Actual itself can open. */
export const exportBackup = () => actual.exportBudget();

/**
 * Opens a backup in place of the current budget, which is kept.
 * Returns a function that goes back to it.
 */
export async function restoreBackup(zip: ArrayBuffer, filename: string): Promise<() => Promise<void>> {
  const before = currentBudget;
  const open = async (id: string) => {
    currentBudget = id;
    storage()?.setItem(OPEN_BUDGET, id);
    await refreshLookups();
  };
  const goBack = async () => {
    if (!before) return;
    await actual.loadBudget(before);
    await open(before);
  };
  try {
    const { id } = await actual.importBudget(zip, { filename });
    await open(id);
  } catch (cause) {
    // The import closes the open budget before it reads the file.
    await goBack();
    throw new Error('That file isn’t a backup this app can read.', { cause });
  }
  return goBack;
}
