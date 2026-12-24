import * as actual from '@actual-app/api';

import { isOffBudget, listBills, listGroups, send } from '.';
import type { Assignment, BudgetMonth, CategoryMonth, Target } from './types';

type MonthCategory = { id: string; budgeted: number; spent: number; balance: number; carryover: boolean };
type MonthGroup = { id: string; is_income: boolean; budgeted: number; spent: number; balance: number; categories: MonthCategory[] };

/** One of Actual's automations. Its amounts are in rupees, not paise. */
type Template = {
  type: string;
  directive: string;
  priority?: number | null;
  amount?: number;
  month?: string;
  annual?: boolean;
  repeat?: number;
  period?: unknown;
  starting?: string;
  hold?: boolean;
  scheduleId?: string;
  name?: string;
};
const PRIORITY = 1;
const base = { directive: 'template', priority: PRIORITY };
const toRupees = (paise: number) => paise / 100;
const toPaise = (rupees: number) => Math.round(rupees * 100);

function readTarget(templates: Template[], scheduleIds: ReadonlyMap<string, string>): Target | null {
  if (!templates.length) return null;
  const [first, second] = templates;
  if (templates.every(t => t.type === 'schedule')) {
    const billIds = templates.flatMap(t => {
      const id = t.scheduleId ?? scheduleIds.get(t.name ?? '');
      return id ? [id] : [];
    });
    return billIds.length ? { kind: 'bills', billIds } : { kind: 'other' };
  }
  const limit = templates.find(t => t.type === 'limit');
  if (templates.length === 2 && limit?.period === 'monthly' && templates.some(t => t.type === 'refill')) {
    return { kind: 'refill', amount: toPaise(limit.amount!) };
  }
  if (second) return { kind: 'other' };
  if (first!.type === 'by' && (!first!.annual || (first!.repeat ?? 1) === 1)) {
    return { kind: 'by', amount: toPaise(first!.amount!), month: first!.month!, yearly: Boolean(first!.annual) };
  }
  const period = first!.period as { period?: string; amount?: number } | undefined;
  if (first!.type === 'periodic' && period?.period === 'month' && period.amount === 1) {
    return { kind: 'monthly', amount: toPaise(first!.amount!) };
  }
  return { kind: 'other' };
}

function writeTarget(target: Target | null, scheduleNames: ReadonlyMap<string, string>, startMonth: string): Template[] {
  switch (target?.kind) {
    case undefined:
      return [];
    case 'monthly':
      return [{ ...base, type: 'periodic', amount: toRupees(target.amount), period: { period: 'month', amount: 1 }, starting: `${startMonth}-01` }];
    case 'refill':
      return [
        { directive: 'template', priority: null, type: 'limit', amount: toRupees(target.amount), period: 'monthly', hold: false },
        { ...base, type: 'refill' },
      ];
    case 'by':
      return [{ ...base, type: 'by', amount: toRupees(target.amount), month: target.month, ...(target.yearly ? { annual: true, repeat: 1 } : {}) }];
    case 'bills':
      return target.billIds.flatMap(id => (scheduleNames.has(id) ? [{ ...base, type: 'schedule', scheduleId: id, name: scheduleNames.get(id)! }] : []));
    case 'other':
      throw new Error('This target can only be changed in Actual.');
  }
}

/** These calls are in Actual's engine but not in its published types. */
const raw = (name: string, args: unknown) => (send as unknown as (name: string, args: unknown) => Promise<unknown>)(name, args);

async function listTargets(): Promise<Map<string, Template[]>> {
  const { data } = (await actual.aqlQuery(actual.q('categories').filter({ goal_def: { $ne: null } }).select(['id', 'goal_def']))) as {
    data: { id: string; goal_def: string | Template[] | null }[];
  };
  return new Map(
    data.flatMap(c => {
      const defs = typeof c.goal_def === 'string' ? (JSON.parse(c.goal_def) as Template[]) : c.goal_def;
      const usable = defs?.filter(t => t.type !== 'error') ?? [];
      return usable.length ? [[c.id, usable] as const] : [];
    }),
  );
}

export async function getMonth(month: string): Promise<BudgetMonth> {
  const [groups, sheet, targets, schedules] = await Promise.all([listGroups(), actual.getBudgetMonth(month), listTargets(), actual.getSchedules()]);
  const numbers = sheet as unknown as {
    toBudget: number; forNextMonth: number; totalIncome: number; totalSpent: number; totalBudgeted: number; lastMonthOverspent: number;
    categoryGroups: MonthGroup[];
  };
  const groupSums = new Map(numbers.categoryGroups.filter(g => !g.is_income).map(g => [g.id, g]));
  const sums = new Map([...groupSums.values()].flatMap(g => g.categories.map(c => [c.id, c] as const)));
  const byName = new Map(schedules.flatMap(s => (s.name ? [[s.name, s.id] as const] : [])));

  return {
    month,
    toBudget: numbers.toBudget,
    held: numbers.forNextMonth,
    income: numbers.totalIncome,
    spent: numbers.totalSpent,
    // The sheet has this as money leaving, so it comes back negative.
    budgeted: Math.abs(numbers.totalBudgeted),
    lastMonthOverspent: numbers.lastMonthOverspent,
    groups: await Promise.all(
      groups.map(async g => {
        const { budgeted = 0, spent = 0, balance = 0 } = groupSums.get(g.id) ?? {};
        return {
          ...g, budgeted, spent, balance,
          categories: await Promise.all(
            g.categories.map(async (c): Promise<CategoryMonth> => {
              const s = sums.get(c.id);
              const templates = targets.get(c.id) ?? [];
              return {
                ...c,
                budgeted: s?.budgeted ?? 0,
                spent: s?.spent ?? 0,
                balance: s?.balance ?? 0,
                carriesOverspending: Boolean(s?.carryover),
                target: readTarget(templates, byName),
                needed: templates.length ? await neededFor(month, c.id, templates) : null,
              };
            }),
          ),
        };
      }),
    ),
  };
}

/** Actual's own answer to how much a category's automations ask for in a month. */
async function neededFor(month: string, categoryId: string, templates: Template[]): Promise<number | null> {
  const { budgeted, errors } = (await raw('budget/dry-run-category-template', { month, categoryId, templates })) as { budgeted: number; errors: string[] };
  return errors.length ? null : Math.max(0, budgeted);
}

export async function setTarget(categoryId: string, target: Target | null, month: string) {
  const names = new Map((await actual.getSchedules()).flatMap(s => (s.name ? [[s.id, s.name] as const] : [])));
  await raw('budget/set-category-automations', {
    categoriesWithTemplates: [{ id: categoryId, templates: writeTarget(target, names, month) }],
    source: 'ui',
  });
}

/** Sets how much each category has been given this month. */
export async function assign(month: string, assignments: Assignment[]) {
  if (assignments.some(a => !Number.isSafeInteger(a.amount))) throw new Error('That amount is too large.');
  await actual.batchBudgetUpdates(async () => {
    for (const { categoryId, amount } of assignments) await actual.setBudgetAmount(month, categoryId, amount);
  });
}

export const setCarriesOverspending = (month: string, categoryId: string, flag: boolean) => actual.setBudgetCarryover(month, categoryId, flag);

/** Keeps money out of this month so that next month starts with it. */
export async function holdForNextMonth(month: string, amount: number) {
  await actual.resetBudgetHold(month);
  if (amount > 0) await actual.holdBudgetForNextMonth(month, amount);
}

/** The months the budget can show, first and last. */
export async function monthBounds(): Promise<{ first: string; last: string }> {
  const months = await actual.getBudgetMonths();
  return { first: months[0]!, last: months.at(-1)! };
}

/**
 * A target that follows bills covers every bill still running in its category.
 * Call after bills change. Without any left, the target goes too.
 */
export async function refreshBillTargets() {
  const month = localMonth();
  const [targets, bills, schedules] = await Promise.all([listTargets(), listBills(), actual.getSchedules()]);
  const byName = new Map(schedules.flatMap(s => (s.name ? [[s.name, s.id] as const] : [])));
  for (const [categoryId, templates] of targets) {
    if (!templates.every(t => t.type === 'schedule')) continue;
    const old = readTarget(templates, byName);
    if (old?.kind !== 'bills') continue;
    const billIds = bills.filter(b => b.category === categoryId && !b.done && !b.isIncome).map(b => b.id);
    await setTarget(categoryId, billIds.length ? { kind: 'bills', billIds } : null, month);
  }
}

const localMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

/** What came into and went out of the budget, with opening balances. For age of money. */
export async function listFlows(): Promise<{ date: string; amount: number }[]> {
  const { data } = (await actual.aqlQuery(
    actual.q('transactions').filter({ 'account.offbudget': false }).select(['date', 'amount', 'payee.transfer_acct']),
  )) as { data: { date: string; amount: number; 'payee.transfer_acct': string | null }[] };
  return data.filter(r => r.amount !== 0 && !(r['payee.transfer_acct'] && !isOffBudget(r['payee.transfer_acct'])));
}
