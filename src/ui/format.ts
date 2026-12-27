import type { EntryType } from '../parser/types';

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });

/** ₹1,02,500 or ₹1,245.50. Takes paise. */
export const inr = (paise: number) => (paise % 100 === 0 ? whole : exact).format(paise / 100 || 0);

export const paiseToText = (paise: number | null) =>
  paise === null ? '' : paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);

/** What is in an amount field, with commas: 125350 as 1,25,350. Anything else stays as it was typed. */
export const groupDigits = (text: string) => text.replace(/^(-?)(\d{4,10})(\.\d*)?$/, (_, sign, n, rest = '') => sign + Number(n).toLocaleString('en-IN') + rest);

/** Without paise, for amounts that are only a guide. */
export const inrRounded = (paise: number) => inr(Math.ceil(paise / 100) * 100);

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

/** "2026-12" as "December", with the year when it is another one. */
export function monthLabel(month: string, today: string, length: 'long' | 'short' = 'long'): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const name = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: length });
  return month.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${y}`;
}

/** Days from `today` to a date; negative when it has passed. */
export const daysUntil = (date: string, today: string) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);

export function dueLabel(date: string, today: string): string {
  const days = daysUntil(date, today);
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days < 0) return days === -1 ? '1 day late' : `${-days} days late`;
  if (days <= 6) return `Due in ${days} days`;
  return `Due ${dayLabel(date)}`;
}

/** Like `textToPaise`, but an empty box or 0 is zero, a minus is allowed, and 500+120-40 is added up. Null when it is not a number. */
export function textToSigned(text: string): number | null {
  const sum = text.replace(/[\s₹,]/g, '').replace(/−/g, '-').match(/^-?[\d.]+([+-][\d.]+)+$/)?.[0].match(/[+-]?[\d.]+/g);
  if (sum) return sum.reduce<number | null>((total, part) => {
    const amount = textToSigned(part.replace(/^\+/, ''));
    return total === null || amount === null ? null : total + amount;
  }, 0);
  const m = text.trim().replace(/−/g, '-').match(/^(-)?\s*₹?\s*(.*)$/)!;
  const rest = m[2]!.replace(/,/g, '');
  if (rest === '' || /^0*(\.0{0,2})?$/.test(rest)) return 0;
  const paise = textToPaise(rest);
  return paise === null ? null : m[1] ? -paise : paise;
}

/** ₹1.2L and ₹35k, for chart axes. */
export function shortInr(paise: number): string {
  const n = Math.abs(paise) / 100;
  const sign = paise < 0 ? '-' : '';
  const cut = (v: number) => String(Number(v.toFixed(v < 10 ? 1 : 0)));
  if (n >= 1e7) return `${sign}₹${cut(n / 1e7)}Cr`;
  if (n >= 1e5) return `${sign}₹${cut(n / 1e5)}L`;
  if (n >= 1e3) return `${sign}₹${cut(n / 1e3)}k`;
  return `${sign}₹${Math.round(n)}`;
}
