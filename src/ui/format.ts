import type { EntryType } from '../parser/types';

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });

/** ₹1,02,500 or ₹1,245.50. Takes paise. */
export const inr = (paise: number) => (paise % 100 === 0 ? whole : exact).format(paise / 100);

export const paiseToText = (paise: number | null) =>
  paise === null ? '' : paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);

/** Reads "1,245.50" as 124550. Null when it is not an amount above zero. */
export function textToPaise(text: string): number | null {
  const m = text.trim().replace(/^₹\s*/, '').replace(/,/g, '').match(/^(\d{1,10})(?:\.(\d{0,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) || null;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const parts = (key: string) => key.split('-').map(Number) as [number, number, number];

export function dayLabel(key: string, now = new Date()): string {
  const [y, m, d] = parts(key);
  const date = new Date(y, m - 1, d);
  if (key === dateKey(now)) return 'Today';
  if (key === dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  return date.toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', ...(y === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** "14:05" as "2:05 pm" */
export function timeLabel(time: string): string {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`;
}

export const TYPE_LABEL: Record<EntryType, string> = {
  expense: 'Spent',
  income: 'Received',
  refund: 'Refund',
  transfer: 'Moved',
};

/** What a log adds to spending: refunds take away, income and transfers do not count. */
export const spending = (log: { type: EntryType; amount: number }) =>
  log.type === 'expense' ? log.amount : log.type === 'refund' ? -log.amount : 0;
