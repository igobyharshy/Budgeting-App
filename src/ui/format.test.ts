import { expect, test } from 'vitest';

import { dayLabel, dueLabel, inr, shortInr, textToPaise, textToSigned, timeLabel } from './format';

test('rupees use Indian grouping', () => {
  expect(inr(10250000)).toBe('₹1,02,500');
  expect(inr(124550)).toBe('₹1,245.50');
  expect(inr(-5)).toBe('-₹0.05');
});
test('typed amounts become whole paise', () => {
  expect(['1,245.5', '₹ 556', '0.07', '1.', '0', '', 'abc', '1.234', '-5'].map(textToPaise)).toEqual([
    124550, 55600, 7, 100, null, null, null, null, null,
  ]);
});
test('days and times read naturally', () => {
  const now = new Date(2027, 0, 1, 9, 0);
  expect(dayLabel('2027-01-01', now)).toBe('Today');
  expect(dayLabel('2026-12-31', now)).toBe('Yesterday');
  expect(dayLabel('2026-12-25', now)).toContain('2026');
  expect([timeLabel('00:05'), timeLabel('12:00'), timeLabel('21:30')]).toEqual(['12:05 am', '12:00 pm', '9:30 pm']);
});
test('a balance can be zero or below, an amount cannot', () => {
  expect(['', '0', '0.00', '-1,200', '−50.5', '₹300', 'x'].map(textToSigned)).toEqual([0, 0, 0, -120000, -5050, 30000, null]);
});
test('due dates count days', () => {
  expect(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-29'].map(d => dueLabel(d, '2026-12-24'))).toEqual([
    '2 days late', '1 day late', 'Due today', 'Due tomorrow', 'Due in 5 days',
  ]);
});
test('axis amounts are short', () => {
  expect([95000, 150000, 3500000, -12000000, 0].map(shortInr)).toEqual(['₹950', '₹1.5k', '₹35k', '-₹1.2L', '₹0']);
});
