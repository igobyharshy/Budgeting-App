// The rules of the budget that are ours rather than Actual's. All pure, all in paise.
import type { Assignment, BudgetMonth, CategoryMonth, Log } from '../engine/types';

export const allCategories = (month: BudgetMonth): CategoryMonth[] => month.groups.flatMap(g => g.categories);
export const visibleCategories = (month: BudgetMonth): CategoryMonth[] =>
  month.groups.filter(g => !g.hidden).flatMap(g => g.categories.filter(c => !c.hidden));

export type Standing =
  /** More went out than was there. */
  | 'overspent'
  /** The target asks for more this month. */
  | 'short'
  /** The target has what it asks for. */
  | 'funded'
  /** No target, or nothing to say. */
  | 'plain';

/** What is still missing for this month's target. */
export const shortBy = (c: Pick<CategoryMonth, 'needed' | 'budgeted'>) => Math.max(0, (c.needed ?? 0) - c.budgeted);

export function standing(c: CategoryMonth): Standing {
  if (c.balance < 0) return 'overspent';
  if (shortBy(c) > 0) return 'short';
  return c.needed !== null ? 'funded' : 'plain';
}

export type Plan = {
  assignments: Assignment[];
  /** What the plan takes from Ready to assign. */
  total: number;
  /** What it would still need if there were more money. */
  missing: number;
};

/**
 * Raises categories to a goal, in the user's order, until the money runs out.
 * It never lowers one and never assigns money that is not there.
 */
export function raiseTo(month: BudgetMonth, goalFor: (c: CategoryMonth) => number): Plan {
  let left = Math.max(0, month.toBudget);
  const plan: Plan = { assignments: [], total: 0, missing: 0 };
  for (const c of visibleCategories(month)) {
    const wants = Math.max(0, goalFor(c) - c.budgeted);
    const gives = Math.min(wants, left);
    plan.missing += wants - gives;
    if (!gives) continue;
    left -= gives;
    plan.total += gives;
    plan.assignments.push({ categoryId: c.id, amount: c.budgeted + gives });
  }
  return plan;
}

export const planTargets = (month: BudgetMonth) => raiseTo(month, c => c.needed ?? 0);

export function planLikeLastMonth(month: BudgetMonth, last: BudgetMonth): Plan {
  const before = new Map(allCategories(last).map(c => [c.id, c.budgeted]));
  return raiseTo(month, c => before.get(c.id) ?? 0);
}

/** The average of the given months, counting only months in which anything was spent at all. */
export function planUsualSpending(month: BudgetMonth, past: BudgetMonth[]): Plan {
  const used = past.filter(m => m.spent !== 0);
  const totals = new Map<string, number>();
  for (const m of used) for (const c of allCategories(m)) totals.set(c.id, (totals.get(c.id) ?? 0) - c.spent);
  // Rounded up to whole rupees, so that a plan reads cleanly.
  return raiseTo(month, c => (used.length ? Math.ceil(Math.max(0, totals.get(c.id) ?? 0) / used.length / 100) * 100 : 0));
}

/** Puts back what a plan changed. */
export const undoPlan = (month: BudgetMonth, plan: Plan): Assignment[] =>
  plan.assignments.map(({ categoryId }) => ({ categoryId, amount: allCategories(month).find(c => c.id === categoryId)!.budgeted }));

export const READY = 'ready';

/** Moves money between two categories, or to or from Ready to assign. */
export function move(month: BudgetMonth, from: string, to: string, amount: number): Assignment[] {
  if (from === to || amount <= 0) return [];
  const change = (id: string, by: number): Assignment[] => {
    const c = allCategories(month).find(x => x.id === id);
    return c ? [{ categoryId: id, amount: c.budgeted + by }] : [];
  };
  return [...change(from, -amount), ...change(to, amount)];
}

/** Where money for an overspent category can come from, the largest first after Ready to assign. */
export function sources(month: BudgetMonth, exceptId: string): { id: string; name: string; available: number }[] {
  return [
    ...(month.toBudget > 0 ? [{ id: READY, name: 'Ready to assign', available: month.toBudget }] : []),
    ...allCategories(month)
      .filter(c => c.id !== exceptId && c.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .map(c => ({ id: c.id, name: c.name, available: c.balance })),
  ];
}

/* What the entries add up to */

/** What an entry adds to spending. Refunds take away; income and moves inside the budget are zero. */
export const spending = (log: Pick<Log, 'effect'>) => -log.effect || 0;
export const isIncome = (log: Pick<Log, 'type' | 'isAdjustment'>) => log.type === 'income' && !log.isAdjustment;

export const inMonth = (month: string) => (log: Pick<Log, 'date'>) => log.date.startsWith(month);

export type MonthTotals = { month: string; income: number; spent: number };

export function totalsByMonth(logs: Log[], months: string[]): MonthTotals[] {
  const totals = new Map(months.map(month => [month, { month, income: 0, spent: 0 }]));
  for (const log of logs) {
    const t = totals.get(log.date.slice(0, 7));
    if (!t) continue;
    t.spent += spending(log);
    if (isIncome(log)) t.income += log.amount;
  }
  return [...totals.values()];
}

/** Spending per category id, largest first. The key is null for entries without one. */
export function spentByCategory(logs: Log[], month: string): { id: string | null; spent: number }[] {
  const totals = new Map<string | null, number>();
  for (const log of logs.filter(inMonth(month))) {
    if (log.effect !== 0) totals.set(log.category, (totals.get(log.category) ?? 0) + spending(log));
  }
  return [...totals].map(([id, spent]) => ({ id, spent })).filter(t => t.spent !== 0).sort((a, b) => b.spent - a.spent);
}

const OUTFLOWS = 10;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * How many days money waits before it is spent. Each rupee spent is matched to
 * the oldest one still there, and the last ten payments are averaged.
 * Null until there are ten payments that money was there for.
 */
export function ageOfMoney(flows: { date: string; amount: number }[]): number | null {
  // Money that arrives on a day is there for that day's spending.
  const sorted = [...flows].sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const waiting: { date: string; amount: number }[] = [];
  const ages: number[] = [];
  let next = 0;
  for (const { date, amount } of sorted) {
    if (amount > 0) {
      waiting.push({ date, amount });
      continue;
    }
    let left = -amount;
    let weighted = 0;
    let matched = 0;
    while (left > 0 && next < waiting.length) {
      const bucket = waiting[next]!;
      const used = Math.min(left, bucket.amount);
      weighted += used * days(bucket.date, date);
      matched += used;
      left -= used;
      bucket.amount -= used;
      if (!bucket.amount) next++;
    }
    if (matched) ages.push(weighted / matched);
  }
  if (ages.length < OUTFLOWS) return null;
  const last = ages.slice(-OUTFLOWS);
  return Math.round(last.reduce((a, b) => a + b, 0) / last.length);
}

/** What everything was worth at the end of each month. */
export function netWorth(changes: { month: string; amount: number }[], months: string[]): { month: string; total: number }[] {
  return months.map(month => ({ month, total: changes.filter(c => c.month <= month).reduce((sum, c) => sum + c.amount, 0) }));
}

/* Months */

export const addMonths = (month: string, by: number): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const at = y * 12 + (m - 1) + by;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
};
export const lastDay = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
};
export const lastMonths = (month: string, count: number) => Array.from({ length: count }, (_, i) => addMonths(month, i - count + 1));
