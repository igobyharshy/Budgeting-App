import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as actual from '@actual-app/api';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';

import {
  addAccount, addBill, addCategory, addGroup, adjustBalance, assign, chooseCategories, closeAccount, editBill, editCategory, exportBackup, getMonth, holdForNextMonth,
  listAccounts, listBills, listGroups, listLogs, listMonthlyChanges, payBill, removeBill, removeCategory, removeLogs, renameAccount, replaceLog, restoreBackup,
  deleteAccount, listFlows, runDueBills, saveLogs, setAliases, setCarriesOverspending, setLogCategory, setTarget, skipBill, start, toSchedule, unskipBill,
} from '.';
import type { BillDraft, LogDraft } from '.';
import { addMonths, allCategories, lastDay, move, planTargets, spending } from '../budget/plan';

// Runs the real Actual engine, in Node instead of in a browser worker.
let dir = '';
let cash = '';
let bank = '';
let card = '';
const categories = new Map<string, string>();
const id = (name: string) => categories.get(name)!;
const readCategories = async () => {
  categories.clear();
  for (const c of (await listGroups()).flatMap(g => g.categories)) categories.set(c.name, c.id);
};

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  dir = await mkdtemp(join(tmpdir(), 'engine-'));
  await start({ dataDir: dir });
  cash = (await listAccounts())[0]!.id;
  bank = await addAccount({ name: 'SBI Savings', type: 'bank', bank: 'SBI' });
  card = await addAccount({ name: 'SBI Credit Card', type: 'credit', bank: 'SBI' });
  await readCategories();
}, 30_000);
afterAll(async () => {
  await actual.shutdown();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true });
});

// Runs in the middle of this month: a monthly bill dated the 29th or later is due on the last day of the month instead.
// The clock keeps running, because Actual tells changes apart by their time.
const RealDate = Date;
const middle = new RealDate();
middle.setDate(15);
const offset = middle.getTime() - RealDate.now();
vi.stubGlobal('Date', class extends RealDate {
  constructor(...args: [] | [number | string | Date]) {
    if (args.length) super(...args);
    else super(RealDate.now() + offset);
  }
  static override now() {
    return RealDate.now() + offset;
  }
});
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const draft = (over: Partial<LogDraft> = {}): LogDraft => ({
  type: 'expense', item: 'McChicken burger', payee: null, amount: 55600, category: id('Eating out'),
  accountId: card, toAccountId: null, date: today, time: '14:05', ...over,
});
const balance = async (id: string) => (await listAccounts()).find(a => a.id === id)!.balance;

test('a new budget has cash and the spending categories', async () => {
  expect((await listAccounts()).map(a => [a.name, a.type, a.balance])).toEqual([
    ['Cash', 'cash', 0], ['SBI Savings', 'bank', 0], ['SBI Credit Card', 'credit', 0],
  ]);
  expect((await listGroups()).map(g => [g.name, g.categories.map(c => c.name)])).toEqual([
    ['Needs', ['Groceries', 'Bills', 'Transport', 'Health']],
    ['Wants', ['Eating out', 'Shopping', 'Entertainment', 'Other']],
    ['Savings', ['Emergency fund']],
  ]);
  expect(await listLogs()).toEqual([]);
});

test('an expense comes back as it went in, with its time', async () => {
  const [saved] = await saveLogs([draft({ payee: 'McDonalds' })]);
  expect(await listLogs()).toEqual([{ ...draft({ payee: 'McDonalds' }), id: saved, billId: null, effect: -55600, needsCategory: false, isAdjustment: false }]);
  expect(await balance(card)).toBe(-55600);
  await removeLogs([saved!]);
  expect(await listLogs()).toEqual([]);
  expect(await balance(card)).toBe(0);
});

test('paying the card bill moves money once and shows once', async () => {
  const [saved] = await saveLogs([draft({ type: 'transfer', item: 'Credit card bill', category: null, amount: 1200000, accountId: bank, toAccountId: card })]);
  const logs = await listLogs();
  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({ type: 'transfer', accountId: bank, toAccountId: card, amount: 1200000, time: '14:05' });
  expect([await balance(bank), await balance(card)]).toEqual([-1200000, 1200000]);
  await removeLogs([saved!]);
  expect([await balance(bank), await balance(card)]).toEqual([0, 0]);
});

test('refunds and income keep their kind', async () => {
  const ids = await saveLogs([
    draft({ type: 'refund', item: 'Amazon', category: id('Shopping'), amount: 49900 }),
    draft({ type: 'income', item: 'Salary', category: null, amount: 8500000, accountId: bank, time: '09:00' }),
    draft({ type: 'refund', item: 'Unknown', category: null, amount: 100, time: '08:00' }),
  ]);
  expect((await listLogs()).map(l => [l.item, l.type, l.effect, l.needsCategory])).toEqual([
    ['Amazon', 'refund', 49900, false], ['Salary', 'income', 0, false], ['Unknown', 'refund', 100, true],
  ]);
  await removeLogs(ids);
});

test('editing replaces the entry, even from expense to transfer', async () => {
  const [saved] = await saveLogs([draft()]);
  await replaceLog(saved!, draft({ type: 'transfer', category: null, accountId: bank, toAccountId: cash, amount: 100 }));
  const logs = await listLogs();
  expect(logs).toHaveLength(1);
  expect([await balance(bank), await balance(cash), await balance(card)]).toEqual([-100, 100, 0]);
  await removeLogs(logs.map(l => l.id));
});

test('one bad draft stops the whole sentence from saving', async () => {
  await expect(saveLogs([draft(), draft({ amount: 0 })])).rejects.toThrow('more than zero');
  await expect(saveLogs([draft(), draft({ type: 'transfer', toAccountId: card })])).rejects.toThrow('different accounts');
  expect(await listLogs()).toEqual([]);
});

test('a day is listed newest first', async () => {
  const ids = await saveLogs([draft({ item: 'Tea', time: '08:00' }), draft({ item: 'Dinner', time: '21:00' }), draft({ item: 'Lunch', time: '13:00' })]);
  expect((await listLogs()).map(l => l.item)).toEqual(['Dinner', 'Lunch', 'Tea']);
  await removeLogs(ids);
});

const month = today.slice(0, 7);
const category = async (name: string, m = month) => allCategories(await getMonth(m)).find(c => c.name === name)!;
/** Every test below leaves the budget as it found it. */
const clear = async () => {
  await removeLogs((await listLogs()).map(l => l.id));
  for (const b of await listBills()) await removeBill(b.id);
  for (const m of [month, addMonths(month, 1)]) {
    await holdForNextMonth(m, 0);
    await assign(m, allCategories(await getMonth(m)).map(c => ({ categoryId: c.id, amount: 0 })));
  }
};

test('income is assigned, spent, and what is left rolls over', async () => {
  await saveLogs([draft({ type: 'income', item: 'Salary', category: null, amount: 5_000_000, accountId: bank }), draft({ amount: 30_000 })]);
  expect(await getMonth(month)).toMatchObject({ toBudget: 5_000_000, income: 5_000_000, spent: -30_000, budgeted: 0 });
  // Spending before assigning: the category is overspent, Ready to assign is not touched.
  expect(await category('Eating out')).toMatchObject({ budgeted: 0, spent: -30_000, balance: -30_000 });

  await assign(month, [{ categoryId: id('Eating out'), amount: 100_000 }]);
  expect(await getMonth(month)).toMatchObject({ toBudget: 4_900_000, budgeted: 100_000 });
  expect((await category('Eating out')).balance).toBe(70_000);
  expect(await category('Eating out', addMonths(month, 1))).toMatchObject({ budgeted: 0, balance: 70_000 });

  // What the entries add up to is what the budget says was spent.
  expect((await listLogs()).reduce((sum, l) => sum + spending(l), 0)).toBe(-(await getMonth(month)).spent);
  await clear();
});

test('overspending comes out of next month, unless the category carries it', async () => {
  await saveLogs([draft({ type: 'income', item: 'Salary', category: null, amount: 100_000, accountId: bank }), draft({ amount: 30_000 })]);
  const next = addMonths(month, 1);
  expect(await getMonth(next)).toMatchObject({ toBudget: 70_000, lastMonthOverspent: -30_000 });
  expect((await category('Eating out', next)).balance).toBe(0);

  await setCarriesOverspending(month, id('Eating out'), true);
  expect(await getMonth(next)).toMatchObject({ toBudget: 100_000, lastMonthOverspent: 0 });
  expect(await category('Eating out', next)).toMatchObject({ balance: -30_000, carriesOverspending: true });
  await setCarriesOverspending(month, id('Eating out'), false);
  await clear();
});

test('money moves between categories, and back to Ready to assign', async () => {
  await saveLogs([draft({ type: 'income', item: 'Salary', category: null, amount: 100_000, accountId: bank })]);
  await assign(month, [{ categoryId: id('Groceries'), amount: 60_000 }]);
  await assign(month, move(await getMonth(month), id('Groceries'), id('Eating out'), 25_000));
  expect([(await category('Groceries')).balance, (await category('Eating out')).balance, (await getMonth(month)).toBudget]).toEqual([35_000, 25_000, 40_000]);
  await assign(month, move(await getMonth(month), id('Eating out'), 'ready', 25_000));
  expect((await getMonth(month)).toBudget).toBe(65_000);
  await clear();
});

test('money can be held for next month', async () => {
  await saveLogs([draft({ type: 'income', item: 'Salary', category: null, amount: 100_000, accountId: bank })]);
  await holdForNextMonth(month, 40_000);
  expect(await getMonth(month)).toMatchObject({ toBudget: 60_000, held: 40_000 });
  await holdForNextMonth(month, 10_000);
  expect(await getMonth(month)).toMatchObject({ toBudget: 90_000, held: 10_000 });
  await clear();
  expect((await getMonth(month)).held).toBe(0);
});

test('each kind of target asks for the right amount and comes back as it went in', async () => {
  const asks = async (target: Parameters<typeof setTarget>[1]) => {
    await setTarget(id('Shopping'), target, month);
    const c = await category('Shopping');
    expect(c.target).toEqual(target);
    return c.needed;
  };
  expect(await asks({ kind: 'monthly', amount: 200_050 })).toBe(200_050);
  expect(await asks({ kind: 'refill', amount: 500_000 })).toBe(500_000);
  // This month and the three after it.
  expect(await asks({ kind: 'by', amount: 1_200_000, month: addMonths(month, 3), yearly: false })).toBe(300_000);
  expect(await asks({ kind: 'by', amount: 1_200_000, month: addMonths(month, 11), yearly: true })).toBe(100_000);
  expect(await asks(null)).toBeNull();

  // A refill asks only for what is missing, and a monthly target asks again.
  await setTarget(id('Shopping'), { kind: 'refill', amount: 500_000 }, month);
  await assign(month, [{ categoryId: id('Shopping'), amount: 500_000 }]);
  await saveLogs([draft({ category: id('Shopping'), amount: 120_000 })]);
  expect((await category('Shopping', addMonths(month, 1))).needed).toBe(120_000);
  await setTarget(id('Shopping'), { kind: 'monthly', amount: 500_000 }, month);
  expect((await category('Shopping', addMonths(month, 1))).needed).toBe(500_000);
  await setTarget(id('Shopping'), null, month);
  await clear();
});

const bill = (over: Partial<BillDraft> = {}): BillDraft => ({
  name: 'Electricity', isIncome: false, amount: 180_000, varies: true, repeat: 'monthly', date: today, accountId: bank, category: id('Bills'), auto: false, ...over,
});

test('a bill asks its category for money, is paid once and moves to next month', async () => {
  const billId = await addBill(bill());
  const [saved] = await listBills();
  expect(saved).toMatchObject({ ...bill(), id: billId, nextDate: today, done: false });
  await setTarget(id('Bills'), { kind: 'bills', billIds: [billId] }, month);
  expect(await category('Bills')).toMatchObject({ target: { kind: 'bills', billIds: [billId] }, needed: 180_000 });

  await payBill(saved!, { amount: 191_300, accountId: bank, date: today, time: '10:00' });
  expect((await listLogs())[0]).toMatchObject({ item: 'Electricity', amount: 191_300, category: id('Bills'), billId, time: '10:00' });
  const [after] = await listBills();
  expect(after!.nextDate.slice(0, 7)).toBe(addMonths(month, 1));
  expect(await category('Bills')).toMatchObject({ spent: -191_300 });
  // Running the service again must not log it twice.
  await runDueBills();
  expect(await listLogs()).toHaveLength(1);
  await setTarget(id('Bills'), null, month);
  await clear();
});

test('a bill set to log itself does so once, in its category', async () => {
  await addBill(bill({ name: 'Netflix', amount: 64_900, varies: false, auto: true, category: id('Entertainment') }));
  await addBill(bill({ name: 'Salary', amount: 5_000_000, varies: false, auto: true, isIncome: true, category: null }));
  await runDueBills();
  await runDueBills();
  const logs = await listLogs();
  expect(logs.map(l => [l.item, l.type, l.amount, l.category === id('Entertainment')]).sort()).toEqual([
    ['Netflix', 'expense', 64_900, true], ['Salary', 'income', 5_000_000, false],
  ]);
  expect((await getMonth(month)).income).toBe(5_000_000);
  await clear();
});

test('bills can be changed, skipped and finished', async () => {
  await addBill(bill());
  const [saved] = await listBills();
  await expect(addBill(bill({ name: 'electricity' }))).rejects.toThrow('already have');
  await editBill(saved!, { ...bill(), name: 'Power', amount: 200_000, category: id('Other') });
  expect((await listBills())[0]).toMatchObject({ name: 'Power', amount: 200_000, category: id('Other'), nextDate: today });
  await skipBill((await listBills())[0]!);
  expect((await listBills())[0]!.nextDate.slice(0, 7)).toBe(addMonths(month, 1));
  await clear();

  await addBill(bill({ name: 'Deposit', repeat: 'once' }));
  await payBill((await listBills())[0]!, { amount: 180_000, accountId: bank, date: today, time: '10:00' });
  expect((await listBills())[0]!.done).toBe(true);
  await clear();
});

test('a late bill stays late until it is paid, and undoing brings the same date back', async () => {
  const past = `${addMonths(month, -1)}-28`;
  await addBill(bill({ date: past }));
  const read = async () => (await listBills())[0]!;
  expect(await read()).toMatchObject({ nextDate: past, repeat: 'monthly' });
  const paymentId = await payBill(await read(), { amount: 180_000, accountId: bank, date: today, time: null });
  const before = { ...(await read()), nextDate: past };
  expect((await read()).nextDate > past).toBe(true);
  await unskipBill(before, paymentId);
  expect(await read()).toMatchObject({ nextDate: past, repeat: 'monthly', name: 'Electricity', category: id('Bills') });
  expect(await listLogs()).toEqual([]);
  await clear();

  // One on the last day of the month is still that after an undo.
  await addBill(bill({ date: `${addMonths(month, 1).slice(0, 4)}-12-31` }));
  const last = await read();
  await skipBill(last);
  await unskipBill(last);
  expect(await read()).toMatchObject({ nextDate: last.nextDate, date: last.date });
  await clear();
});

test('an entry that pays a bill keeps the name and category the user gave it', async () => {
  await addBill(bill({ name: 'Netflix' }));
  const [netflix] = await listBills();
  const [saved] = await saveLogs([draft({ item: 'Netflix for mom', category: id('Shopping'), billId: netflix!.id })]);
  expect((await listLogs())[0]).toMatchObject({ item: 'Netflix for mom', category: id('Shopping'), billId: netflix!.id });
  await replaceLog(saved!, draft({ item: 'Films', category: id('Entertainment'), billId: netflix!.id }));
  expect((await listLogs())[0]).toMatchObject({ item: 'Films', category: id('Entertainment') });
  await clear();
});

test('a target that follows bills keeps up when they change', async () => {
  const a = await addBill(bill({ name: 'Power', amount: 100_000 }));
  await setTarget(id('Bills'), { kind: 'bills', billIds: [a] }, month);
  const b = await addBill(bill({ name: 'Water', amount: 30_000 }));
  expect((await category('Bills')).target).toEqual({ kind: 'bills', billIds: expect.arrayContaining([a, b]) as string[] });
  expect((await category('Bills')).needed).toBe(130_000);
  const [power] = (await listBills()).filter(x => x.id === a);
  await editBill(power!, { ...bill({ name: 'Electric' }), amount: 90_000 });
  expect((await category('Bills')).needed).toBe(120_000);
  await removeBill(b);
  expect((await category('Bills')).target).toEqual({ kind: 'bills', billIds: [a] });
  await removeBill(a);
  expect((await category('Bills')).target).toBe(null);
  await clear();
});

test('a bill outlives its category', async () => {
  const [group] = await listGroups();
  const gone = await addCategory('Club', group!.id);
  await addBill(bill({ name: 'Club fee', category: gone }));
  await removeCategory(gone, null);
  const [left] = await listBills();
  expect(left!.category).toBe(null);
  await payBill(left!, { amount: 1000, accountId: bank, date: today, time: null });
  expect((await listLogs())[0]).toMatchObject({ item: 'Club fee', needsCategory: true });
  await clear();
});

test('every rupee is in one place: accounts equal categories, what is ready and what is held', async () => {
  const start = (await listAccounts()).reduce((s, a) => s + a.balance, 0);
  await saveLogs([
    draft({ type: 'income', item: 'Salary', category: null, amount: 9_000_001, accountId: bank }),
    draft({ amount: 33_333 }), draft({ amount: 1 }), draft({ type: 'refund', amount: 1_250, category: id('Shopping') }),
    draft({ type: 'transfer', item: '', category: null, accountId: bank, toAccountId: card, amount: 20_000 }),
    draft({ date: lastDay(month), amount: 700, category: id('Groceries') }),
  ]);
  await assign(month, [{ categoryId: id('Eating out'), amount: 30_000 }, { categoryId: id('Groceries'), amount: 5_000 }]);
  await holdForNextMonth(month, 100_000);
  const total = 9_000_001 - 33_333 - 1 + 1_250 - 700 + start;
  const sum = async (m: string) => {
    const b = await getMonth(m);
    return b.toBudget + b.held + allCategories(b).reduce((s, c) => s + c.balance, 0);
  };
  const opening = (await listFlows()).reduce((s, f) => s + f.amount, 0);
  expect(await sum(month)).toBe(opening);
  expect(opening).toBe(total);
  // Overspending moved into Ready to assign, and nothing was lost on the way.
  expect(await sum(addMonths(month, 1))).toBe(opening);
  // Three screens, one number.
  const logs = await listLogs();
  expect(-(await getMonth(month)).spent).toBe(logs.reduce((s, l) => s + spending(l), 0));
  await clear();
});

test('an account added by mistake goes away with its opening balance', async () => {
  const ready = (await getMonth(month)).toBudget;
  const wrong = await addAccount({ name: 'Wrong', type: 'bank', balance: 500_000 });
  expect((await getMonth(month)).toBudget).toBe(ready + 500_000);
  await deleteAccount(wrong);
  expect((await getMonth(month)).toBudget).toBe(ready);
  expect((await listAccounts()).some(a => a.name === 'Wrong')).toBe(false);
});

test('bills at the end of a month never skip a short one', () => {
  expect(toSchedule('monthly', '2026-12-31')).toMatchObject({ patterns: [{ type: 'day', value: -1 }] });
  expect(toSchedule('monthly', '2026-12-28')).not.toHaveProperty('patterns');
  expect(toSchedule('yearly', '2028-02-29')).toMatchObject({ start: '2028-02-28' });
  expect(lastDay('2027-02')).toBe('2027-02-28');
});

test('money sent to an investment counts as spending, and coming back as income', async () => {
  const fund = await addAccount({ name: 'Mutual fund', type: 'investment', balance: 1_000_000 });
  // Outside the budget, so its opening balance is not money to assign.
  expect((await getMonth(month)).toBudget).toBe(0);
  await saveLogs([draft({ type: 'transfer', item: 'SIP', category: id('Emergency fund'), accountId: bank, toAccountId: fund, amount: 50_000 })]);
  expect((await listLogs())[0]).toMatchObject({ type: 'transfer', accountId: bank, toAccountId: fund, effect: -50_000, category: id('Emergency fund') });
  expect((await category('Emergency fund')).spent).toBe(-50_000);
  await clear();

  await saveLogs([draft({ type: 'transfer', item: 'Sold', category: null, accountId: fund, toAccountId: bank, amount: 70_000 })]);
  expect((await listLogs())[0]).toMatchObject({ type: 'transfer', accountId: fund, toAccountId: bank, amount: 70_000, needsCategory: false });
  expect(await getMonth(month)).toMatchObject({ toBudget: 70_000, spent: 0 });
  expect(await balance(fund)).toBe(930_000);
  // An expense paid from outside the budget leaves the budget alone.
  await saveLogs([draft({ item: 'Fee', accountId: fund, amount: 500 })]);
  expect((await listLogs()).find(l => l.item === 'Fee')).toMatchObject({ effect: 0, needsCategory: false });
  expect((await getMonth(month)).spent).toBe(0);
  await clear();
});

test('opening balances are money to assign, and a debt takes from it', async () => {
  const wallet = await addAccount({ name: 'Paytm', type: 'wallet', balance: 200_000 });
  expect((await getMonth(month)).toBudget).toBe(200_000);
  await addAccount({ name: 'HDFC Credit Card', type: 'credit', balance: -50_000 });
  expect((await getMonth(month)).toBudget).toBe(150_000);
  expect(await listLogs()).toEqual([]);
  expect((await listMonthlyChanges(today)).filter(c => c.accountId === wallet)).toEqual([{ month, accountId: wallet, amount: 200_000 }]);
  await expect(addAccount({ name: 'paytm', type: 'wallet' })).rejects.toThrow('already have');
  await renameAccount(wallet, 'Paytm Wallet');
  // One with entries cannot disappear while money is in it.
  await expect(closeAccount(wallet)).rejects.toThrow();
});

test('reconciling changes the balance and Ready to assign, not spending or income totals', async () => {
  const before = await getMonth(month);
  const id = await adjustBalance(bank, 12_345, today, '11:00');
  expect(await balance(bank)).toBe(12_345);
  const after = await getMonth(month);
  expect(after.toBudget - before.toBudget).toBe(12_345);
  expect((await listLogs())[0]).toMatchObject({ id, isAdjustment: true, effect: 0 });
  expect(await adjustBalance(bank, 12_345, today, '11:00')).toBeNull();
  await adjustBalance(bank, 0, today, '11:01');
  expect((await listLogs())[0]).toMatchObject({ isAdjustment: true, effect: 0 });
  await clear();
});

test('categories can be added, renamed, moved, hidden and merged', async () => {
  const group = await addGroup('Family');
  const pets = await addCategory('Pets', group);
  expect((await listGroups()).at(-1)).toMatchObject({ name: 'Family', categories: [{ name: 'Pets', icon: 'pet' }] });
  const food = (await listGroups()).flatMap(g => g.categories).find(c => c.name === 'Eating out')!;
  await editCategory(food, { name: 'Food', groupId: group, icon: 'food', hue: 2, hidden: false });
  expect((await listGroups()).at(-1)!.categories.map(c => [c.name, c.key, c.hue])).toEqual([['Pets', null, 0], ['Food', 'Eating out', 2]]);
  await expect(addCategory('food', group)).rejects.toThrow('already have');

  await saveLogs([draft({ category: pets, amount: 900 })]);
  await assign(month, [{ categoryId: pets, amount: 1000 }]);
  await removeCategory(pets, food.id);
  expect((await listLogs())[0]!.category).toBe(food.id);
  expect(await category('Food')).toMatchObject({ budgeted: 1000, spent: -900 });
  const moved = (await listGroups()).flatMap(g => g.categories).find(c => c.name === 'Food')!;
  await editCategory(moved, { name: 'Eating out', groupId: (await listGroups()).find(g => g.name === 'Wants')!.id, icon: 'food', hue: 0, hidden: false });
  await clear();
});

test('an entry without a category is found and sorted', async () => {
  const [log] = await saveLogs([draft({ category: null })]);
  expect((await listLogs())[0]).toMatchObject({ needsCategory: true, effect: -55600 });
  await setLogCategory(log!, id('Shopping'));
  expect((await listLogs())[0]).toMatchObject({ needsCategory: false, category: id('Shopping'), time: '14:05' });
  await clear();
});

test('setup keeps the chosen categories and drops the unused rest', async () => {
  await chooseCategories(new Set(['Rent', 'Groceries', 'Eating out', 'Bills']));
  const names = (await listGroups()).map(g => [g.name, g.categories.map(c => c.name)]);
  expect(names).toEqual([['Needs', ['Rent', 'Groceries', 'Bills']], ['Wants', ['Eating out']], ['Family', []]]);
  await readCategories();
});

test('filling targets never assigns more than there is', async () => {
  const start = (await getMonth(month)).toBudget;
  await setTarget(id('Groceries'), { kind: 'monthly', amount: start - 100 }, month);
  await setTarget(id('Rent'), { kind: 'monthly', amount: 500 }, month);
  const plan = planTargets(await getMonth(month));
  await assign(month, plan.assignments);
  expect(await getMonth(month)).toMatchObject({ toBudget: 0, budgeted: start });
  expect(plan.missing).toBe(400);
  for (const name of ['Groceries', 'Rent']) await setTarget(id(name), null, month);
  await clear();
});

test('nicknames are kept on the account', async () => {
  const account = (await listAccounts()).find(a => a.id === card)!;
  await setAliases(account, ['sbi card', 'sbi card', 'blue card']);
  expect((await listAccounts()).find(a => a.id === card)!.aliases).toEqual(['sbi card', 'blue card']);
});

test('a backup restores what it held, and can be undone', async () => {
  await saveLogs([draft({ item: 'Before' })]);
  const zip = await exportBackup();
  await saveLogs([draft({ item: 'After', time: '15:00' })]);

  const goBack = await restoreBackup(new Uint8Array(zip).buffer, 'backup.zip');
  expect((await listLogs()).map(l => [l.item, l.time, l.category])).toEqual([['Before', '14:05', id('Eating out')]]);
  expect((await listAccounts()).find(a => a.name === 'SBI Credit Card')!.aliases).toContain('sbi card');
  await goBack();
  expect((await listLogs()).map(l => l.item)).toEqual(['After', 'Before']);
});

test('a broken backup leaves the budget open', async () => {
  await expect(restoreBackup(new TextEncoder().encode('not a zip').buffer, 'x.zip')).rejects.toThrow('backup');
  expect((await listLogs()).map(l => l.item)).toEqual(['After', 'Before']);
});
