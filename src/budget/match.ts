// Finds the bill that an entry pays, so that typing "netflix 499" also ticks off Netflix.
import type { Bill } from '../engine/types';
import type { EntryType } from '../parser/types';

type Paid = { type: EntryType; item: string; payee: string | null; date: string };

/** How far from its due date a payment still counts as that bill. */
const NEAR_DAYS: Record<Bill['repeat'], number> = { once: 31, weekly: 3, fortnightly: 6, monthly: 12, quarterly: 20, yearly: 31 };

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function billFor(entry: Paid, bills: Bill[]): Bill | null {
  if (entry.type !== 'expense' && entry.type !== 'income') return null;
  const words = [entry.item, entry.payee ?? ''].map(plain);
  return bills
    .filter(b => !b.done && b.isIncome === (entry.type === 'income') && days(b.nextDate, entry.date) <= NEAR_DAYS[b.repeat])
    // The whole name, or its words inside what was typed: "Netflix subscription" pays "Netflix".
    .filter(b => plain(b.name).trim() && words.some(w => w.includes(plain(b.name))))
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}
