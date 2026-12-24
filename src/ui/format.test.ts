import { expect, test } from 'vitest';

import { dayLabel, inr, spending, textToPaise, timeLabel } from './format';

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
test('only expenses and refunds change spending', () => {
  const amount = 100;
  expect((['expense', 'refund', 'income', 'transfer'] as const).map(type => spending({ type, amount }))).toEqual([100, -100, 0, 0]);
});
