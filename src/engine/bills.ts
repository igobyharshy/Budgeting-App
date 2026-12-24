import * as actual from '@actual-app/api';

import { incomeCategory, isIncomeCategory, knownCategory, isOffBudget, refreshBillTargets, refreshLookups, removeLogs, saveLogs, send } from '.';
import type { Bill, BillDraft, LogDraft, Repeat } from './types';

type RecurConfig = {
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval?: number;
  start: string;
  patterns?: { type: 'day'; value: number }[];
  endMode?: 'never';
};
type Schedule = Awaited<ReturnType<typeof actual.getSchedules>>[number];

const RULES: Record<Exclude<Repeat, 'once'>, Pick<RecurConfig, 'frequency' | 'interval'>> = {
  weekly: { frequency: 'weekly', interval: 1 },
  fortnightly: { frequency: 'weekly', interval: 2 },
  monthly: { frequency: 'monthly', interval: 1 },
  quarterly: { frequency: 'monthly', interval: 3 },
  yearly: { frequency: 'yearly', interval: 1 },
};

const dayOf = (date: string) => Number(date.slice(8));

/** Not every month has a 29th, 30th or 31st, so those repeat on the last day instead of skipping months. */
export const repeatsOnLastDay = (repeat: Repeat, date: string) => (repeat === 'monthly' || repeat === 'quarterly') && dayOf(date) > 28;

export function toSchedule(repeat: Repeat, date: string): string | RecurConfig {
  if (repeat === 'once') return date;
  // 29 February comes once in four years; the bill comes every year.
  const start = repeat === 'yearly' && date.endsWith('-02-29') ? `${date.slice(0, 8)}28` : date;
  return {
    ...RULES[repeat], start, endMode: 'never',
    ...(repeatsOnLastDay(repeat, date) ? { patterns: [{ type: 'day' as const, value: -1 }] } : {}),
  };
}

function readRepeat(date: Schedule['date']): Repeat {
  if (typeof date === 'string') return 'once';
  const interval = date.interval ?? 1;
  const found = Object.entries(RULES).find(([, r]) => r.frequency === date.frequency && r.interval === interval);
  return (found?.[0] as Repeat | undefined) ?? 'monthly';
}

const setAction = (field: string, value: unknown, type: string) => ({ op: 'set' as const, field, value, type });
type Rule = Awaited<ReturnType<typeof actual.getRules>>[number];
type Action = { op?: string; field?: string | null; value?: unknown };
const actionValue = (rule: Rule | undefined, field: string) => {
  const found = (rule?.actions as Action[] | undefined)?.find(a => a.op === 'set' && a.field === field)?.value;
  return typeof found === 'string' ? found : null;
};

export async function listBills(): Promise<Bill[]> {
  const [schedules, rules, payees] = await Promise.all([actual.getSchedules(), actual.getRules(), actual.getPayees()]);
  const byId = new Map(rules.map(r => [r.id, r]));
  const names = new Map(payees.map(p => [p.id, p.name]));
  return schedules
    .filter(s => s.next_date && s.account)
    .map((s): Bill => {
      const amount = typeof s.amount === 'object' && s.amount ? Math.round((s.amount.num1 + s.amount.num2) / 2) : (s.amount ?? 0);
      return {
        id: s.id,
        name: s.name ?? names.get(s.payee ?? '') ?? 'Bill',
        isIncome: amount > 0,
        amount: Math.abs(amount),
        varies: s.amountOp !== 'is',
        repeat: readRepeat(s.date),
        date: typeof s.date === 'string' ? s.date : s.date.start,
        accountId: s.account!,
        category: knownCategory(actionValue(byId.get(s.rule ?? ''), 'category')),
        auto: Boolean(s.posts_transaction),
        nextDate: s.next_date!,
        done: Boolean(s.completed),
      };
    })
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate) || a.name.localeCompare(b.name));
}

async function payeeFor(name: string): Promise<string> {
  const same = (await actual.getPayees()).find(p => !p.transfer_acct && p.name.toLowerCase() === name.toLowerCase());
  return same?.id ?? actual.createPayee({ name });
}

function check(draft: BillDraft) {
  if (!draft.name.trim()) throw new Error('Give it a name.');
  if (!Number.isInteger(draft.amount) || draft.amount <= 0) throw new Error('Amount must be more than zero.');
  if (!draft.accountId) throw new Error('Pick an account.');
}

const categoryFor = (d: BillDraft) => (isOffBudget(d.accountId) ? null : d.isIncome ? incomeCategory() : d.category);

/** Actual sorts what a bill posts by the rule behind it, so the category and name go there. */
async function setRule(ruleId: string, draft: BillDraft) {
  const rule = (await actual.getRules()).find(r => r.id === ruleId);
  if (!rule) return;
  const kept = (rule.actions as Action[]).filter(a => !(a.op === 'set' && (a.field === 'category' || a.field === 'notes')));
  const category = categoryFor(draft);
  const actions = [...kept, setAction('notes', draft.name.trim(), 'string'), ...(category ? [setAction('category', category, 'id')] : [])];
  await actual.updateRule({ ...rule, actions: actions as Rule['actions'] });
}

const toFields = async (d: BillDraft) => ({
  name: d.name.trim(),
  posts_transaction: d.auto,
  payee: await payeeFor(d.name.trim()),
  account: d.accountId,
  amount: d.isIncome ? d.amount : -d.amount,
  amountOp: d.varies ? ('isapprox' as const) : ('is' as const),
  date: toSchedule(d.repeat, d.date),
});

async function checkBillName(name: string, ownId?: string) {
  const taken = (await actual.getSchedules()).some(s => s.id !== ownId && s.name?.toLowerCase() === name.trim().toLowerCase());
  if (taken) throw new Error(`You already have a bill called “${name.trim()}”.`);
}

export async function addBill(draft: BillDraft): Promise<string> {
  check(draft);
  await checkBillName(draft.name);
  const id = await actual.createSchedule(await toFields(draft));
  await keepPastDate(id, draft);
  await setRule((await actual.getSchedules()).find(s => s.id === id)!.rule!, draft);
  await refreshLookups();
  await refreshBillTargets();
  return id;
}

export async function editBill(bill: Bill, draft: BillDraft) {
  check(draft);
  await checkBillName(draft.name, bill.id);
  const { date, ...fields } = await toFields(draft);
  // Leaving the date alone keeps an overdue bill overdue.
  const isMoved = draft.repeat !== bill.repeat || draft.date !== bill.nextDate;
  await actual.updateSchedule(bill.id, isMoved ? { ...fields, date } : fields, isMoved);
  if (isMoved) await keepPastDate(bill.id, draft);
  await setRule((await actual.getSchedules()).find(s => s.id === bill.id)!.rule!, draft);
  await refreshLookups();
  await refreshBillTargets();
}

export async function removeBill(id: string) {
  await actual.deleteSchedule(id);
  await refreshBillTargets();
}

const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * Makes a repeating bill due on a given date. Actual only looks forward from
 * today for the next one, except for a single date. So the bill gets that
 * date alone, and then its repeat rule back.
 */
async function setNextDate(id: string, nextDate: string, when: Schedule['date'] | ReturnType<typeof toSchedule>) {
  await actual.updateSchedule(id, { date: nextDate }, true);
  const ruleId = (await actual.getSchedules()).find(s => s.id === id)?.rule;
  const rule = (await actual.getRules()).find(r => r.id === ruleId);
  if (!rule) throw new Error('That bill is gone.');
  await actual.updateRule({ ...rule, conditions: rule.conditions.map(c => (c.field === 'date' ? { ...c, value: when } : c)) as Rule['conditions'] });
}

/** A bill added with a date that has passed is late, not a month away. */
async function keepPastDate(id: string, { repeat, date }: BillDraft) {
  if (repeat !== 'once' && date < localToday()) await setNextDate(id, date, toSchedule(repeat, date));
}

/** Moves on to the next date without logging anything. A one-time bill is finished. */
export async function skipBill(bill: Bill) {
  if (bill.repeat === 'once') await send('schedule/update', { schedule: { id: bill.id, completed: true } });
  else await send('schedule/skip-next-date', { id: bill.id });
  if (bill.repeat === 'once') await refreshBillTargets();
}

/** Takes back a payment or a skip, so that the bill is due again when it was. */
export async function unskipBill(bill: Bill, paymentId?: string) {
  if (paymentId) await removeLogs([paymentId]);
  if (bill.repeat === 'once') {
    await send('schedule/update', { schedule: { id: bill.id, completed: false } });
    await refreshBillTargets();
    return;
  }
  const schedule = (await actual.getSchedules()).find(s => s.id === bill.id);
  if (schedule) await setNextDate(bill.id, bill.nextDate, schedule.date);
}

/** Logs a payment and moves the bill on. */
export async function payBill(bill: Bill, payment: Pick<LogDraft, 'amount' | 'accountId' | 'date' | 'time'>): Promise<string> {
  const [id] = await saveLogs([{
    ...payment,
    type: bill.isIncome ? 'income' : 'expense',
    item: bill.name,
    payee: bill.name,
    category: bill.category && !(bill.isIncome && !isIncomeCategory(bill.category)) ? bill.category : null,
    toAccountId: null,
    billId: bill.id,
  }]);
  await skipBill(bill);
  return id!;
}

/** Lets Actual log what is due and set to log itself. */
export async function runDueBills() {
  await send('schedule/force-run-service', true);
}

/** The dates a bill falls on in a range, for the calendar and the month's total. */
export async function billDates(repeat: Repeat, date: string, start: string, end: string): Promise<string[]> {
  return actual.getScheduleDates(toSchedule(repeat, date), { start, end });
}
