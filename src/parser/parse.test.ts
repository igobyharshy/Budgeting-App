import { describe, expect, test } from 'vitest';

import { parseLog } from './parse';
import { ACCOUNTS, DESIGN, EVERYDAY, HARD, LATER, NOW } from './sentences';
import type { Sentence } from './sentences';

const parse = (text: string, extra = {}) => parseLog(text, { now: NOW, accounts: ACCOUNTS, ...extra });

const check = ([text, want, date, time, account, category, type]: Sentence) => {
  const { entries } = parse(text);
  expect(entries.map(e => e.amount)).toEqual(want.map(([, rupees]) => Math.round(rupees * 100)));
  want.forEach(([item], i) => expect(entries[i]!.item.toLowerCase()).toContain(item));
  const first = entries[0];
  if (!first) return;
  expect({ date: first.date, time: first.time, account: first.account.id }).toEqual({
    date,
    time: time ?? '14:00',
    account,
  });
  if (category !== undefined) expect(first.category).toBe(category);
  expect(first.type).toBe(type ?? 'expense');
};

describe('sentences the rules were designed on', () => {
  test.each(DESIGN)('%s', (...row) => check(row));
});
describe('everyday sentences', () => {
  test.each(EVERYDAY)('%s', (...row) => check(row));
});
describe('hard sentences', () => {
  test.each(HARD)('%s', (...row) => check(row));
});
describe('later sentences', () => {
  test.each(LATER)('%s', (...row) => check(row));
});

const only = (text: string, extra = {}) => {
  const { entries } = parse(text, extra);
  expect(entries).toHaveLength(1);
  return entries[0]!;
};

describe('accounts', () => {
  test('asks when a bank has two accounts', () => {
    const { account } = only('burger 556 with my SBI card');
    expect(account).toMatchObject({ id: null, options: ['SBI Savings', 'SBI Credit Card'], phrase: 'sbi card' });
  });
  test('a nickname settles it', () => {
    const accounts = ACCOUNTS.map(a => (a.id === 'SBI Credit Card' ? { ...a, aliases: ['sbi card'] } : a));
    expect(only('burger 556 with my SBI card', { accounts }).account.id).toBe('SBI Credit Card');
    expect(only('burger 556 from SBI savings', { accounts }).account.id).toBe('SBI Savings');
  });
  test('a nickname for a card does not swallow a UPI payment', () => {
    const accounts = ACCOUNTS.map(a => (a.id === 'HDFC Credit Card' ? { ...a, aliases: ['hdfc'] } : a));
    expect(only('burger 556 hdfc', { accounts }).account.id).toBe('HDFC Credit Card');
    expect(only('burger 556 hdfc upi', { accounts }).account.id).toBe('HDFC Savings');
  });
  test('offers to add a bank the user has not set up', () => {
    const { account } = only('burger 556 with my Axis credit card');
    expect(account.create).toEqual([{ bank: 'Axis', type: 'credit', name: 'Axis Credit Card' }]);
  });
  test('uses the account from last time only when none is said', () => {
    const habits = new Map([['coffee', { accountId: 'ICICI Credit Card', category: 'Shopping' }]]);
    expect(only('coffee 180', { habits })).toMatchObject({
      account: { id: 'ICICI Credit Card', fromHabit: true },
      category: 'Shopping',
    });
    expect(only('coffee 180 cash', { habits }).account).toMatchObject({ id: 'Cash', fromHabit: false });
  });
  test('each expense keeps its own account and date', () => {
    const { entries } = parse('auto 80 cash yesterday and chai 15 hdfc upi today');
    expect(entries.map(e => [e.account.id, e.date])).toEqual([
      ['Cash', '2026-12-23'],
      ['HDFC Savings', '2026-12-24'],
    ]);
  });
  test('a clock time stays with its own day', () => {
    const { entries } = parse('Uber 220 yesterday 6 pm and today 240 rupees cash');
    expect(entries.map(e => `${e.date} ${e.time}`)).toEqual(['2026-12-23 18:00', '2026-12-24 14:00']);
  });
  test('money moved between accounts has both ends', () => {
    expect(only('withdrew 5000 from SBI savings').toAccount?.id).toBe('Cash');
    expect(only('transferred 5000 from SBI savings to HDFC savings').toAccount?.id).toBe('HDFC Savings');
    expect(only('paid credit card bill 12000 HDFC credit card from SBI savings').toAccount?.id).toBe('HDFC Credit Card');
  });
});

describe('dates and times', () => {
  const at = (text: string, now: Date) => {
    const { date, time } = parseLog(text, { now, accounts: ACCOUNTS }).entries[0]!;
    return `${date} ${time}`;
  };
  test('defaults to now', () => expect(at('tea 10 cash', new Date(2026, 0, 31, 23, 59))).toBe('2026-01-31 23:59'));
  test('yesterday crosses a month and a year', () => {
    expect(at('tea 10 cash yesterday', new Date(2026, 2, 1, 9, 5))).toBe('2026-02-28 09:05');
    expect(at('tea 10 cash yesterday', new Date(2027, 0, 1, 9, 5))).toBe('2026-12-31 09:05');
  });
  test('a date with no year is the last one that happened', () =>
    expect(at('rent 9000 cash 28 December', new Date(2027, 0, 3, 10, 0))).toBe('2026-12-28 10:00'));
  test('29 February is a real day in a leap year', () =>
    expect(at('rent 9000 cash 29 Feb', new Date(2024, 2, 3, 10, 0))).toBe('2024-02-29 10:00'));
  test('an evening time said the next morning was yesterday', () =>
    expect(at('dinner 900 cash at 9 pm', new Date(2026, 11, 24, 8, 0))).toBe('2026-12-23 21:00'));
  test('a time with no am or pm is the last one that happened', () => {
    expect(at('tea 10 cash at 6:30', new Date(2026, 11, 24, 14, 0))).toBe('2026-12-24 06:30');
    expect(at('tea 10 cash at 6:30', new Date(2026, 11, 24, 20, 0))).toBe('2026-12-24 18:30');
  });
  test('"last week" is marked as a guess', () => expect(only('shoes 800 last week cash').dateIsGuess).toBe(true));
  test('hours ago can cross midnight', () =>
    expect(at('cab 300 cash 2 hours ago', new Date(2026, 11, 24, 1, 0))).toBe('2026-12-23 23:00'));
});

describe('money', () => {
  test('is kept in whole paise', () => {
    expect(only('milk 0.1 rupees cash').amount).toBe(10);
    expect(only('milk 1,430.75 cash').amount).toBe(143075);
    expect(only('dinner 100 split 3 ways cash').amount).toBe(3333);
  });
  test('sums say how they were worked out', () => expect(only('2 coffees 180 each cash').math).toBe('2 × 180'));
  test('missing amount is left empty, not guessed', () => expect(only('2 coffees cash').amount).toBeNull());
});

test('negated purchases log nothing', () => {
  expect(parse("didn't buy the shoes for 2000")).toMatchObject({ entries: [], negated: true });
  expect(only("didn't buy shoes for 2000 but bought socks for 200 cash").amount).toBe(20000);
});

test('marks point at the words that were read', () => {
  const text = 'Hey, McChicken burger for ₹556 using my SBI credit card yesterday';
  expect(parse(text).marks.map(m => [m.role, text.slice(m.start, m.end)])).toEqual([
    ['item', 'McChicken burger'],
    ['amount', '₹556'],
    ['account', 'SBI credit card'],
    ['when', 'yesterday'],
  ]);
});

test('any mix of words gives a valid reading', () => {
  const words = [...DESIGN, ...EVERYDAY, ...HARD, ...LATER].flatMap(([t]) => t.split(' '));
  words.push('', '.', ',', '₹', '/-', '0', '99999999', '31/2', '25:99', '\n', 'half', 'each', 'total', 'x', '०५', 'न');
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < 5000; run++) {
    const text = Array.from({ length: 1 + random(12) }, () => words[random(words.length)]).join(' ');
    const { entries, marks } = parse(text);
    for (const e of entries) {
      expect(e.amount === null || (Number.isInteger(e.amount) && e.amount > 0), text).toBe(true);
      expect(e.date, text).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(e.time, text).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
    }
    marks.forEach((m, i) => expect(m.start >= (marks[i - 1]?.end ?? 0) && m.end <= text.length, text).toBe(true));
  }
});
