import { expect, test } from 'vitest';

import { entryFromMessage, readBankMessage } from './sms';

const now = new Date(2026, 11, 24, 14, 5);
const read = (text: string) => readBankMessage(text, now);

test.each([
  ['Sent Rs.240.00 From HDFC Bank A/C *1234 To SWIGGY On 23/12/26 Ref 435612345678', 'expense', 24000, 'Swiggy', '1234', 'HDFC', false, '2026-12-23'],
  ['Dear UPI user A/C X9876 debited by 556.0 on date 24Dec26 trf to MCDONALDS Refno 435698761234 -SBI', 'expense', 55600, 'Mcdonalds', '9876', 'SBI', false, '2026-12-24'],
  ['INR 1,299.00 spent on ICICI Bank Card XX4321 on 22-Dec-26 at AMAZON. Avl Lmt: INR 45,000.00', 'expense', 129900, 'Amazon', '4321', 'ICICI', true, '2026-12-22'],
  ['Your a/c XX1234 is debited for Rs.150.00 on 24-12-26 and VPA uber@axl credited. UPI Ref 1234', 'expense', 15000, null, '1234', null, false, '2026-12-24'],
  ['ICICI Bank Acct XX987 debited for Rs 80.00 on 24-Dec-26; RAVI TEA credited. UPI:43561.', 'expense', 8000, 'Ravi Tea', '987', 'ICICI', false, '2026-12-24'],
  ['Rs.50000.00 credited to HDFC Bank A/c XX1234 on 01-12-26 by ACME SOFTWARE. Avl bal Rs.62,300.10', 'income', 5000000, 'Acme Software', '1234', 'HDFC', false, '2026-12-01'],
] as const)('%s', (text, type, amount, payee, ending, bank, isCard, date) => {
  expect(read(text)).toMatchObject({ type, amount, payee, ending, bank, isCard, date });
});

test.each([
  '123456 is the OTP for Rs.500 on your HDFC Bank card XX1234',
  'Your credit card XX4321 bill of Rs 12,000 is due on 05-01-27',
  'Rs 500 on your card XX1234 was declined',
  'paid 240 for lunch with my SBI card',
  'lunch 240',
  'I spent rs 500 on petrol yesterday from my hdfc account',
])('is left to the sentence reader: %s', text => expect(read(text)).toBeNull());

test('it learns which account the last digits mean', () => {
  const message = read('INR 1,299.00 spent on ICICI Bank Card XX4321 on 22-Dec-26 at AMAZON.')!;
  const card = { id: 'a', name: 'My card', type: 'credit' as const, bank: 'ICICI' };
  const second = { id: 'b', name: 'Other card', type: 'credit' as const, bank: 'ICICI' };
  expect(entryFromMessage(message, [], now).account.create[0]).toEqual({ bank: 'ICICI', type: 'credit', name: 'ICICI Credit Card' });
  expect(entryFromMessage(message, [card], now).account.id).toBe('a');
  expect(entryFromMessage(message, [card, second], now).account).toMatchObject({ id: null, options: ['a', 'b'], phrase: 'card ending 4321' });
  expect(entryFromMessage(message, [card, { ...second, aliases: ['card ending 4321'] }], now).account.id).toBe('b');
});
