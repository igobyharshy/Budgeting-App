import * as actual from '@actual-app/api';

import { INCOME_CATEGORY } from '../parser/vocabulary';
import { guessLook, HUES, TEMPLATE } from './looks';
import { idToTime, plainNote, readLine, readMeta, timeToId, writeLine, writeMeta } from './meta';
import type { Account, Category, Group, Log, LogDraft, NewAccountInput } from './types';

export type * from './types';
export * from './bills';
export * from './budget';

const BUDGET_NAME = 'My budget';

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
  schedule: string | null;
  'account.offbudget': boolean;
  'payee.name': string | null;
  'payee.transfer_acct': string | null;
};
type Engine = Awaited<ReturnType<typeof actual.init>>;

export const send = ((...args: unknown[]) => (engine!.send as (...a: unknown[]) => unknown)(...args)) as Engine['send'];

let engine: Engine | null = null;
let currentBudget: string | null = null;
let categoryNames = new Map<string, string>();
let incomeId = '';
/** Actual's own income category for opening balances. Reconciling uses it too. */
let openingId = '';
let incomeIds = new Set<string>();
let transferPayees = new Map<string, string>();
let offBudget = new Map<string, boolean>();

/** Two tabs cannot hold the same database, so the second one says so instead of failing. */
async function takeLock() {
  if (typeof navigator === 'undefined' || !navigator.locks) return;
  const isOurs = await new Promise<boolean>(resolve => {
    void navigator.locks.request('budget-open', { ifAvailable: true }, lock => {
      resolve(lock !== null);
      // Held for as long as this page is open.
      return lock ? new Promise(() => undefined) : undefined;
    });
  });
  if (!isOurs) throw new OpenElsewhereError();
}

/** Set by a test that starts the engine twice. */
const noLock = typeof window === 'undefined';

async function createBudget() {
  await actual.runImport(BUDGET_NAME, async () => {
    for (const { group, categories } of TEMPLATE) {
      const id = await actual.createCategoryGroup({ name: group });
      // Actual puts a new category at the top of its group.
      for (const c of categories.filter(c => c.isStarter).reverse()) await actual.createCategory({ name: c.name, group_id: id });
    }
  });
  await send('preferences/save', { id: 'numberFormat', value: 'comma-dot-in' });
  await send('preferences/save', { id: 'defaultCurrencyCode', value: 'INR' });
  const cash = await actual.createAccount({ name: 'Cash' }, 0);
  await actual.updateNote(`account-${cash}`, writeMeta(null, { type: 'cash', aliases: [] }));
}

/** `server` is where the budget syncs, for a device that is signed in. Actual has to know it before it opens the budget. */
export async function start({ dataDir = '/documents', server }: { dataDir?: string; server?: string } = {}) {
  if (!noLock) await takeLock();
  engine = await actual.init({ dataDir });
  if (server) await send('set-server-url', { url: server, validate: false });
  const budgets = (await actual.getBudgets()).filter(b => b.id);
  // After a restore there are two. The last one opened is the one in use.
  const budget = budgets.find(b => b.id === remembered()) ?? budgets[0];
  if (budget?.id) await actual.loadBudget(budget.id);
  else await createBudget();
  await opened(budget?.id ?? (await actual.getBudgets()).find(b => b.id)?.id ?? null);
  // Asks the browser not to clear the budget when space runs low.
  if (typeof navigator !== 'undefined') void navigator.storage?.persist?.();
}

const OPEN_BUDGET = 'open-budget';
const storage = () => (typeof localStorage === 'undefined' ? null : localStorage);
const remembered = () => storage()?.getItem(OPEN_BUDGET);

/** Call after another budget was loaded. */
export async function opened(id: string | null) {
  currentBudget = id;
  if (id) storage()?.setItem(OPEN_BUDGET, id);
  await refreshLookups();
}
export const openBudgetId = () => currentBudget;

/** Reads what other calls need. Runs again whenever categories or accounts change. */
export async function refreshLookups() {
  const [categories, payees, accounts] = await Promise.all([actual.getCategories(), actual.getPayees(), actual.getAccounts()]);
  const real = categories.filter(c => 'group_id' in c && c.group_id);
  const income = real.filter(c => 'is_income' in c && c.is_income);
  categoryNames = new Map(real.map(c => [c.id, c.name]));
  incomeIds = new Set(income.map(c => c.id));
  openingId = income.find(c => c.name.toLowerCase() === 'starting balances')?.id ?? '';
  incomeId = income.find(c => c.name === INCOME_CATEGORY)?.id ?? income.find(c => c.id !== openingId)?.id ?? openingId;
  transferPayees = new Map(payees.flatMap(p => (p.transfer_acct ? [[p.transfer_acct, p.id] as const] : [])));
  offBudget = new Map(accounts.map(a => [a.id, Boolean(a.offbudget)]));
}
export const incomeCategory = () => incomeId;
/** Null for a category that has been deleted. */
export const knownCategory = (id: string | null) => (id && categoryNames.has(id) ? id : null);
export const isIncomeCategory = (id: string) => incomeIds.has(id);
export const isOffBudget = (accountId: string) => offBudget.get(accountId) ?? false;

export async function listNotes(): Promise<Map<string, string>> {
  const { data } = (await actual.aqlQuery(actual.q('notes').select(['id', 'note']))) as { data: { id: string; note: string | null }[] };
  return new Map(data.flatMap(n => (n.note ? [[n.id, n.note] as const] : [])));
}

/* Categories */

/** Spending categories in the user's order. Income is not one of them. */
export async function listGroups(): Promise<Group[]> {
  const [groups, notes] = await Promise.all([actual.getCategoryGroups(), listNotes()]);
  return groups
    .filter(g => !g.is_income)
    .map(g => ({
      id: g.id,
      name: g.name,
      hidden: Boolean(g.hidden),
      categories: (g.categories ?? []).map(c => ({ ...describeCategory(c, notes.get(c.id)), groupId: g.id })),
    }));
}

function describeCategory(c: { id: string; name: string; hidden?: boolean }, note: string | undefined): Omit<Category, 'groupId'> {
  const saved = readLine(note);
  const guess = guessLook(c.name);
  return {
    id: c.id,
    name: c.name,
    hidden: Boolean(c.hidden),
    key: typeof saved?.key === 'string' ? saved.key : null,
    icon: typeof saved?.icon === 'string' ? saved.icon : guess.icon,
    hue: typeof saved?.hue === 'number' && saved.hue in HUES ? saved.hue : guess.hue,
  };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function checkName(name: string, taken: { id: string; name: string }[], ownId?: string) {
  if (!name.trim()) throw new Error('Give it a name.');
  if (taken.some(t => t.id !== ownId && sameName(t.name, name))) throw new Error(`You already have “${name.trim()}”.`);
}

export async function addGroup(name: string): Promise<string> {
  checkName(name, await listGroups());
  const id = await actual.createCategoryGroup({ name: name.trim() });
  // New groups go to the end, before income.
  await send('category-group-move', { id, targetId: null });
  return id;
}

export async function addCategory(name: string, groupId: string, look = guessLook(name)): Promise<string> {
  const groups = await listGroups();
  checkName(name, groups.flatMap(g => g.categories));
  const id = await actual.createCategory({ name: name.trim(), group_id: groupId });
  await send('category-move', { id, groupId, targetId: null });
  await actual.updateNote(id, writeLine(null, look));
  await refreshLookups();
  return id;
}

export type CategoryEdit = { name: string; groupId: string; icon: string; hue: number; hidden: boolean };

export async function editCategory(category: Category, edit: CategoryEdit) {
  const groups = await listGroups();
  checkName(edit.name, groups.flatMap(g => g.categories), category.id);
  const notes = await listNotes();
  // Remembers what it was called first, so words like "burger" still find it.
  const key = category.key ?? category.name;
  await actual.updateNote(category.id, writeLine(notes.get(category.id), { key, icon: edit.icon, hue: edit.hue }));
  await actual.updateCategory(category.id, { name: edit.name.trim(), hidden: edit.hidden });
  if (edit.groupId !== category.groupId) await send('category-move', { id: category.id, groupId: edit.groupId, targetId: null });
  await refreshLookups();
}

/** The user's own note on a category. */
export async function setCategoryNote(id: string, text: string) {
  const saved = readLine((await listNotes()).get(id));
  await actual.updateNote(id, saved ? writeLine(text, saved) : text.trim());
}

/** Its entries and its money go to `transferTo`. */
export async function removeCategory(id: string, transferTo: string | null) {
  await actual.deleteCategory(id, transferTo ?? undefined);
  await refreshLookups();
}
/** Whether deleting it needs somewhere for its entries and money to go. */
export const categoryIsUsed = (id: string) => send('must-category-transfer', { id }) as Promise<boolean>;

export async function editGroup(id: string, name: string, hidden: boolean) {
  checkName(name, await listGroups(), id);
  await actual.updateCategoryGroup(id, { name: name.trim(), hidden });
}
export const removeGroup = async (id: string) => {
  await actual.deleteCategoryGroup(id);
  await refreshLookups();
};

/** Puts a category or group just before another, or last when `beforeId` is null. */
export const moveCategory = (id: string, groupId: string, beforeId: string | null) => send('category-move', { id, groupId, targetId: beforeId });
export const moveGroup = (id: string, beforeId: string | null) => send('category-group-move', { id, targetId: beforeId });

/** Makes the budget hold exactly these template categories, keeping any that are in use. */
export async function chooseCategories(names: ReadonlySet<string>) {
  for (const { group, categories } of TEMPLATE) {
    let groups = await listGroups();
    let target = groups.find(g => sameName(g.name, group))?.id;
    for (const c of categories) {
      const existing = groups.flatMap(g => g.categories).find(x => sameName(x.name, c.name));
      if (names.has(c.name) && !existing) {
        target ??= await addGroup(group);
        await addCategory(c.name, target, c.look);
      } else if (!names.has(c.name) && existing && !(await categoryIsUsed(existing.id))) {
        await removeCategory(existing.id, null);
      }
    }
    groups = await listGroups();
    const left = groups.find(g => sameName(g.name, group));
    if (left && !left.categories.length) await removeGroup(left.id);
    // Back in the order they were shown in, with the user's own ones after.
    const own = new Map(left?.categories.map(c => [c.name.toLowerCase(), c.id]));
    const first = left?.categories.find(c => !categories.some(t => sameName(t.name, c.name)))?.id ?? null;
    for (const c of categories) {
      const id = own.get(c.name.toLowerCase());
      if (left && id) await moveCategory(id, left.id, first);
    }
  }
}

/* Accounts */

export async function listAccounts(): Promise<Account[]> {
  const [accounts, notes] = await Promise.all([actual.getAccounts(), listNotes()]);
  return Promise.all(
    accounts.map(async a => ({
      id: a.id,
      name: a.name,
      balance: await actual.getAccountBalance(a.id),
      offBudget: Boolean(a.offbudget),
      closed: Boolean(a.closed),
      ...readMeta(notes.get(`account-${a.id}`), a.name),
    })),
  );
}

export const isTrackedOnly = (type: Account['type']) => type === 'investment' || type === 'loan';

export async function addAccount({ name, type, bank, balance = 0 }: NewAccountInput): Promise<string> {
  checkName(name, await actual.getAccounts());
  const id = await actual.createAccount({ name: name.trim(), offbudget: isTrackedOnly(type) }, balance);
  await actual.updateNote(`account-${id}`, writeMeta(null, { type, bank, aliases: [] }));
  await refreshLookups();
  return id;
}

export async function renameAccount(id: string, name: string) {
  checkName(name, await actual.getAccounts(), id);
  await actual.updateAccount(id, { name: name.trim() });
}

/** Actual deletes an account that has no entries and hides one that has. */
export async function closeAccount(id: string) {
  await actual.closeAccount(id);
  await refreshLookups();
}
/** For one added by mistake. Its opening balance goes with it. */
export async function deleteAccount(id: string) {
  await actual.deleteAccount(id);
  await refreshLookups();
}
export const reopenAccount = (id: string) => actual.reopenAccount(id);

/** Remembers what the user calls an account. A phrase points to one account at a time. */
export async function setAliases(account: Account, aliases: string[]) {
  const id = `account-${account.id}`;
  const note = (await listNotes()).get(id);
  await actual.updateNote(id, writeMeta(note, { type: account.type, bank: account.bank, aliases: [...new Set(aliases)] }));
}

const ADJUSTMENT = 'Balance adjustment';

/**
 * Makes an account match what the bank says. The difference goes to or comes
 * from Ready to assign, as in Actual and YNAB. Returns the entry, if one was needed.
 */
export async function adjustBalance(accountId: string, actualBalance: number, date: string, time: string): Promise<string | null> {
  const difference = actualBalance - (await actual.getAccountBalance(accountId));
  if (difference === 0) return null;
  const imported_id = timeToId(time);
  await actual.addTransactions(accountId, [{
    date, amount: difference, notes: ADJUSTMENT, imported_id, cleared: true,
    category: isOffBudget(accountId) ? undefined : openingId || incomeId,
  }]);
  return findByKey(imported_id);
}

/* Entries */

export async function listLogs(): Promise<Log[]> {
  const result = (await actual.aqlQuery(
    actual.q('transactions').filter({ starting_balance_flag: false }).select([
      'id', 'account', 'amount', 'notes', 'date', 'imported_id', 'transfer_id', 'category', 'sort_order', 'schedule',
      'account.offbudget', 'payee.name', 'payee.transfer_acct',
    ]),
  )) as { data: Row[] };

  return result.data
    .filter(r => !isSecondHalf(r))
    .map(r => ({ order: r.sort_order ?? 0, log: toLog(r) }))
    .sort(
      (a, b) =>
        b.log.date.localeCompare(a.log.date) ||
        (b.log.time ?? '').localeCompare(a.log.time ?? '') ||
        b.order - a.order,
    )
    .map(({ log }) => log);
}

/**
 * A transfer is two rows, shown as one. The side in the budget stands for both,
 * because it carries the category. Otherwise it is the side money left.
 */
function isSecondHalf(r: Row): boolean {
  const other = r['payee.transfer_acct'];
  if (!other || !r.transfer_id) return false;
  const isOff = Boolean(r['account.offbudget']);
  if (isOff !== isOffBudget(other)) return isOff;
  return r.amount > 0 || (r.amount === 0 && r.account > other);
}

function toLog(r: Row): Log {
  const other = r['payee.transfer_acct'];
  const isIncome = r.category !== null && incomeIds.has(r.category);
  const isAdjustment = r.category === openingId && openingId !== '';
  const type = other ? 'transfer' : isIncome ? (r.amount >= 0 ? 'income' : 'expense') : r.amount > 0 ? 'refund' : 'expense';
  const payee = other ? null : r['payee.name'];
  const isOff = Boolean(r['account.offbudget']);
  const isInside = other !== null && !isOff && !isOffBudget(other);
  const counts = !isOff && !isInside;
  return {
    id: r.id,
    type,
    item: r.notes ?? payee ?? '',
    payee,
    amount: Math.abs(r.amount),
    category: r.category,
    accountId: other && r.amount > 0 ? other : r.account,
    toAccountId: other ? (r.amount > 0 ? r.account : other) : null,
    date: r.date,
    time: idToTime(r.imported_id),
    billId: r.schedule,
    effect: counts && !isIncome ? r.amount : 0,
    needsCategory: counts && r.category === null,
    isAdjustment,
  };
}

/** Whether a move between these two accounts takes money out of or into the budget. */
export const crossesBudget = (from: string, to: string | null) => to !== null && isOffBudget(from) !== isOffBudget(to);

function toRow(d: LogDraft) {
  if (!Number.isInteger(d.amount) || d.amount <= 0) throw new Error('Amount must be more than zero.');
  if (d.category && !categoryNames.has(d.category)) throw new Error('That category is gone. Pick another.');
  const shared = { notes: d.item, date: d.date, ...(d.billId ? { schedule: d.billId } : {}) };
  if (d.type === 'transfer') {
    if (!d.toAccountId || d.toAccountId === d.accountId) throw new Error('Choose two different accounts.');
    // Written from the side in the budget, so that the category lands there.
    const isIntoBudget = isOffBudget(d.accountId) && !isOffBudget(d.toAccountId);
    const [account, other, sign] = isIntoBudget ? [d.toAccountId, d.accountId, 1] : [d.accountId, d.toAccountId, -1];
    const payee = transferPayees.get(other);
    if (!payee) throw new Error('That account cannot receive transfers.');
    const category = !crossesBudget(d.accountId, d.toAccountId) ? undefined : isIntoBudget ? (d.category ?? incomeId) : (d.category ?? undefined);
    return { account, row: { ...shared, amount: sign * d.amount, payee, category } };
  }
  const isOff = isOffBudget(d.accountId);
  return {
    account: d.accountId,
    row: {
      ...shared,
      amount: d.type === 'expense' ? -d.amount : d.amount,
      category: isOff ? undefined : d.type === 'income' ? (d.category && incomeIds.has(d.category) ? d.category : incomeId) : (d.category ?? undefined),
      ...(d.payee ? { payee_name: d.payee } : {}),
    },
  };
}

/** Saves the drafts and returns their ids, in the same order. */
export async function saveLogs(drafts: LogDraft[]): Promise<string[]> {
  // Checked first, so that a bad draft cannot leave half a sentence saved.
  const rows = drafts.map(d => ({ ...toRow(d), key: timeToId(d.time) }));
  for (const { account, row, key } of rows) {
    await actual.addTransactions(account, [{ ...row, imported_id: key, cleared: true }], { runTransfers: true });
  }
  const ids = await Promise.all(rows.map(r => findByKey(r.key)));
  // Actual gives an entry that pays a bill the bill's own name and category. What the user chose wins.
  for (const [i, { row }] of rows.entries()) {
    if ('schedule' in row) await actual.updateTransaction(ids[i]!, { notes: row.notes, category: (row.category ?? null) as string });
  }
  return ids;
}

async function findByKey(key: string): Promise<string> {
  const { data } = (await actual.aqlQuery(actual.q('transactions').filter({ imported_id: key }).select(['id']))) as { data: { id: string }[] };
  if (!data[0]) throw new Error('The entry was not saved.');
  return data[0].id;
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

/** Sorts one entry without touching anything else about it. */
export const setLogCategory = (id: string, category: string) => actual.updateTransaction(id, { category });

/** Opening balances and everything up to today, per account and month. For net worth. */
export async function listMonthlyChanges(today: string): Promise<{ month: string; accountId: string; amount: number }[]> {
  const { data } = (await actual.aqlQuery(
    actual.q('transactions').filter({ date: { $lte: today } }).groupBy([{ $month: '$date' }, 'account']).select([
      { month: { $month: '$date' } }, 'account', { amount: { $sum: '$amount' } },
    ]),
  )) as { data: { month: string; account: string; amount: number }[] };
  return data.map(r => ({ month: r.month, accountId: r.account, amount: r.amount }));
}

/* Backups */

/** A zip that Actual itself can open. */
export const exportBackup = () => actual.exportBudget();

export type BackupKind = 'actual' | 'ynab4' | 'ynab5';
export const backupKind = (filename: string): BackupKind =>
  /\.json$/i.test(filename) ? 'ynab5' : /\.ynab4(\.zip)?$/i.test(filename) ? 'ynab4' : 'actual';

/**
 * Opens a backup in place of the current budget, which is kept.
 * Returns a function that goes back to it.
 */
export async function restoreBackup(file: ArrayBuffer, filename: string): Promise<() => Promise<void>> {
  const before = currentBudget;
  const goBack = async () => {
    if (!before) return;
    await actual.loadBudget(before);
    await opened(before);
  };
  try {
    const { id } = await actual.importBudget(file, { filename, type: backupKind(filename) });
    await opened(id);
  } catch (cause) {
    // The import closes the open budget before it reads the file.
    await goBack();
    throw new Error('That file isn’t a backup this app can read.', { cause });
  }
  return goBack;
}

export { plainNote };
