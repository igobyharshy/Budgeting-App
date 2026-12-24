import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as actual from '@actual-app/api';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';

import {
  addAccount, exportBackup, listAccounts, listCategories, listLogs, removeLogs, replaceLog, restoreBackup, saveLogs, setAliases, start,
} from '.';
import type { LogDraft } from '.';

// Runs the real Actual engine, in Node instead of in a browser worker.
let dir = '';
let cash = '';
let bank = '';
let card = '';

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  dir = await mkdtemp(join(tmpdir(), 'engine-'));
  await start(dir);
  cash = (await listAccounts())[0]!.id;
  bank = await addAccount({ name: 'SBI Savings', type: 'bank', bank: 'SBI' });
  card = await addAccount({ name: 'SBI Credit Card', type: 'credit', bank: 'SBI' });
}, 30_000);
afterAll(async () => {
  await actual.shutdown();
  await rm(dir, { recursive: true });
});

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const draft = (over: Partial<LogDraft> = {}): LogDraft => ({
  type: 'expense', item: 'McChicken burger', payee: null, amount: 55600, category: 'Eating out',
  accountId: card, toAccountId: null, date: today, time: '14:05', ...over,
});
const balance = async (id: string) => (await listAccounts()).find(a => a.id === id)!.balance;

test('a new budget has cash and the spending categories', async () => {
  expect((await listAccounts()).map(a => [a.name, a.type, a.balance])).toEqual([
    ['Cash', 'cash', 0], ['SBI Savings', 'bank', 0], ['SBI Credit Card', 'credit', 0],
  ]);
  expect(listCategories()).toContain('Eating out');
  expect(listCategories()).not.toContain('Income');
  expect(await listLogs()).toEqual([]);
});

test('an expense comes back as it went in, with its time', async () => {
  const [id] = await saveLogs([draft({ payee: 'McDonalds' })]);
  expect(await listLogs()).toEqual([{ ...draft({ payee: 'McDonalds' }), id }]);
  expect(await balance(card)).toBe(-55600);
  await removeLogs([id!]);
  expect(await listLogs()).toEqual([]);
  expect(await balance(card)).toBe(0);
});

test('paying the card bill moves money once and shows once', async () => {
  const [id] = await saveLogs([draft({ type: 'transfer', item: 'Credit card bill', category: null, amount: 1200000, accountId: bank, toAccountId: card })]);
  const logs = await listLogs();
  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({ type: 'transfer', accountId: bank, toAccountId: card, amount: 1200000, time: '14:05' });
  expect([await balance(bank), await balance(card)]).toEqual([-1200000, 1200000]);
  await removeLogs([id!]);
  expect([await balance(bank), await balance(card)]).toEqual([0, 0]);
});

test('refunds and income keep their kind', async () => {
  const ids = await saveLogs([
    draft({ type: 'refund', item: 'Amazon', category: 'Shopping', amount: 49900 }),
    draft({ type: 'income', item: 'Salary', category: 'Income', amount: 8500000, accountId: bank, time: '09:00' }),
    draft({ type: 'refund', item: 'Unknown', category: null, amount: 100, time: '08:00' }),
  ]);
  expect((await listLogs()).map(l => [l.item, l.type, l.category])).toEqual([
    ['Amazon', 'refund', 'Shopping'], ['Salary', 'income', 'Income'], ['Unknown', 'refund', null],
  ]);
  await removeLogs(ids);
});

test('editing replaces the entry, even from expense to transfer', async () => {
  const [id] = await saveLogs([draft()]);
  await replaceLog(id!, draft({ type: 'transfer', category: null, accountId: bank, toAccountId: cash, amount: 100 }));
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
  expect((await listLogs()).map(l => [l.item, l.time, l.category])).toEqual([['Before', '14:05', 'Eating out']]);
  expect((await listAccounts()).find(a => a.name === 'SBI Credit Card')!.aliases).toContain('sbi card');
  await goBack();
  expect((await listLogs()).map(l => l.item)).toEqual(['After', 'Before']);
});

test('a broken backup leaves the budget open', async () => {
  await expect(restoreBackup(new TextEncoder().encode('not a zip').buffer, 'x.zip')).rejects.toThrow('backup');
  expect((await listLogs()).map(l => l.item)).toEqual(['After', 'Before']);
});
