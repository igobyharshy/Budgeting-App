import { expect, test } from 'vitest';

import type { Bill } from '../engine/types';
import { billFor } from './match';

const bill = (over: Partial<Bill> = {}): Bill => ({
  id: 'b', name: 'Netflix', isIncome: false, amount: 49900, varies: false, repeat: 'monthly', date: '2026-01-27', accountId: 'a', category: null, auto: false,
  nextDate: '2026-12-27', done: false, ...over,
});
const entry = (item: string, date = '2026-12-24') => ({ type: 'expense' as const, item, payee: null, date });

test('typing a bill’s name near its date pays it', () => {
  expect(billFor(entry('Netflix subscription'), [bill()])?.id).toBe('b');
  expect(billFor({ ...entry('Subscription'), payee: 'Netflix' }, [bill()])?.id).toBe('b');
  expect(billFor(entry('Netflix', '2026-12-10'), [bill()])).toBe(null);
  expect(billFor(entry('Parent gift'), [bill({ name: 'Rent' })])).toBe(null);
});
test('money in and money out never settle each other, and finished bills are left alone', () => {
  expect(billFor({ ...entry('Netflix'), type: 'income' }, [bill()])).toBe(null);
  expect(billFor(entry('Netflix'), [bill({ done: true })])).toBe(null);
});
test('the more particular name wins', () => {
  expect(billFor(entry('Phone bill mom'), [bill({ id: '1', name: 'Phone' }), bill({ id: '2', name: 'Phone bill' })])?.id).toBe('2');
});
