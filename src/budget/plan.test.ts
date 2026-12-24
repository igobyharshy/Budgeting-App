import { expect, test } from 'vitest';

import type { BudgetMonth, CategoryMonth, Log } from '../engine/types';
import {
  addMonths, ageOfMoney, lastDay, lastMonths, move, netWorth, planLikeLastMonth, planTargets, planUsualSpending, READY, shortBy, sources, spentByCategory, standing,
  totalsByMonth, undoPlan,
} from './plan';

const category = (id: string, over: Partial<CategoryMonth> = {}): CategoryMonth => ({
  id, name: id, groupId: 'g', hidden: false, key: null, icon: '', hue: 0,
  budgeted: 0, spent: 0, balance: 0, carriesOverspending: false, target: null, needed: null, ...over,
});
const month = (toBudget: number, categories: CategoryMonth[], over: Partial<BudgetMonth> = {}): BudgetMonth => ({
  month: '2026-12', toBudget, held: 0, income: 0, spent: 0, budgeted: 0, lastMonthOverspent: 0,
  groups: [{ id: 'g', name: 'G', hidden: false, budgeted: 0, spent: 0, balance: 0, categories }], ...over,
});
const log = (over: Partial<Log>): Log => ({
  id: '1', type: 'expense', item: '', payee: null, amount: 100, category: 'a', accountId: 'x', toAccountId: null,
  date: '2026-12-05', time: null, effect: -100, needsCategory: false, isAdjustment: false, ...over,
});

test('targets fill in order and stop when the money runs out', () => {
  const m = month(1000, [category('rent', { needed: 700, budgeted: 200 }), category('food', { needed: 900 }), category('fun', { needed: 100 })]);
  const plan = planTargets(m);
  expect(plan).toEqual({ assignments: [{ categoryId: 'rent', amount: 700 }, { categoryId: 'food', amount: 500 }], total: 1000, missing: 500 });
  expect(undoPlan(m, plan)).toEqual([{ categoryId: 'rent', amount: 200 }, { categoryId: 'food', amount: 0 }]);
});

test('a plan never lowers a category, and assigns nothing when Ready to assign is negative', () => {
  expect(planTargets(month(1000, [category('a', { needed: 100, budgeted: 300 })])).assignments).toEqual([]);
  expect(planTargets(month(-500, [category('a', { needed: 100 })]))).toEqual({ assignments: [], total: 0, missing: 100 });
});

test('hidden categories are left out of plans', () => {
  expect(planTargets(month(1000, [category('a', { needed: 100, hidden: true })])).total).toBe(0);
});

test('like last month and usual spending', () => {
  const now = month(100_000, [category('a', { budgeted: 1000 }), category('b')]);
  expect(planLikeLastMonth(now, month(0, [category('a', { budgeted: 3000 }), category('b', { budgeted: 500 })])).assignments).toEqual([
    { categoryId: 'a', amount: 3000 }, { categoryId: 'b', amount: 500 },
  ]);
  const past = [
    month(0, [category('a', { spent: -10_001 })], { spent: -10_001 }),
    month(0, [category('a', { spent: -20_000 })], { spent: -20_000 }),
    // Before the budget started: it must not pull the average down.
    month(0, [category('a')], { spent: 0 }),
  ];
  expect(planUsualSpending(now, past).assignments).toEqual([{ categoryId: 'a', amount: 15_100 }]);
});

test('moving money changes both sides, or one when the other is Ready to assign', () => {
  const m = month(500, [category('a', { budgeted: 100, balance: 100 }), category('b', { budgeted: 0, balance: -40 })]);
  expect(move(m, 'a', 'b', 40)).toEqual([{ categoryId: 'a', amount: 60 }, { categoryId: 'b', amount: 40 }]);
  expect(move(m, READY, 'b', 40)).toEqual([{ categoryId: 'b', amount: 40 }]);
  expect(move(m, 'a', READY, 30)).toEqual([{ categoryId: 'a', amount: 70 }]);
  expect(move(m, 'a', 'a', 30)).toEqual([]);
  expect(sources(m, 'b').map(s => s.id)).toEqual([READY, 'a']);
});

test('standing puts overspending before a short target', () => {
  expect(standing(category('a', { balance: -1, needed: 100 }))).toBe('overspent');
  expect(standing(category('a', { needed: 100, budgeted: 99 }))).toBe('short');
  expect(standing(category('a', { needed: 100, budgeted: 100 }))).toBe('funded');
  expect(standing(category('a', { balance: 10 }))).toBe('plain');
  expect(shortBy(category('a', { needed: 100, budgeted: 150 }))).toBe(0);
});

test('refunds lower spending, and moves and adjustments do not count', () => {
  const logs = [
    log({}), log({ effect: 30, type: 'refund', amount: 30 }), log({ effect: 0, type: 'transfer', category: null }),
    log({ effect: 0, type: 'income', amount: 900, category: 'income' }),
    log({ effect: 0, type: 'income', amount: 70, isAdjustment: true }),
    log({ effect: -5, category: null, date: '2026-11-30' }),
  ];
  expect(totalsByMonth(logs, ['2026-11', '2026-12'])).toEqual([{ month: '2026-11', income: 0, spent: 5 }, { month: '2026-12', income: 900, spent: 70 }]);
  expect(spentByCategory(logs, '2026-12')).toEqual([{ id: 'a', spent: 70 }]);
  expect(spentByCategory(logs, '2026-11')).toEqual([{ id: null, spent: 5 }]);
});

test('age of money matches spending to the oldest money', () => {
  const spend = (date: string, amount = 100) => ({ date, amount: -amount });
  const ten = Array.from({ length: 10 }, () => spend('2026-01-31'));
  expect(ageOfMoney([{ date: '2026-01-01', amount: 1000 }, ...ten])).toBe(30);
  expect(ageOfMoney([{ date: '2026-01-01', amount: 1000 }, ...ten.slice(1)])).toBeNull();
  // Half from January, half from the 21st.
  expect(ageOfMoney([{ date: '2026-01-01', amount: 500 }, { date: '2026-01-21', amount: 500 }, ...ten])).toBe(20);
  // Spending with no money behind it has no age.
  expect(ageOfMoney([...ten, ...ten])).toBeNull();
  // A salary that comes in the same day was there to spend.
  expect(ageOfMoney([...ten, { date: '2026-01-31', amount: 1000 }])).toBe(0);
});

test('net worth runs on from earlier months', () => {
  expect(netWorth([{ month: '2026-01', amount: 100 }, { month: '2026-03', amount: -30 }], ['2026-02', '2026-03'])).toEqual([
    { month: '2026-02', total: 100 }, { month: '2026-03', total: 70 },
  ]);
});

test('months cross years and know their length', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2026-01', -1)).toBe('2025-12');
  expect(lastDay('2028-02')).toBe('2028-02-29');
  expect(lastMonths('2027-01', 3)).toEqual(['2026-11', '2026-12', '2027-01']);
});
