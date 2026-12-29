// Reads a bank or UPI message that was pasted into the log box.
// The app never reads messages by itself.
import { BANKS, categorise } from './vocabulary';
import type { Entry, ParserAccount } from './types';

export type BankMessage = {
  type: 'expense' | 'income';
  amount: number;
  payee: string | null;
  category: string | null;
  /** The digits a bank uses to name an account, such as "1234". */
  ending: string | null;
  bank: string | null;
  isCard: boolean;
  /** YYYY-MM-DD, when the message has one. */
  date: string | null;
};

const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi;
const OUT = /\b(debited|spent|sent|paid|withdrawn|purchase|deducted|txn of|transaction of)\b/i;
const IN = /\b(credited|received|deposited|refund(?:ed)?)\b/i;
const NOT_MONEY = /\b(otp|one time password|due on|minimum due|total due|will be debited|requested|declined|failed)\b/i;
const ACCOUNT = /\b(?:a\/c|ac|acct|account|card)\b[^\d\n]{0,24}?(?:[x*]+|no\.?\s*|ending\s*(?:with|in)?\s*)?\s*(\d{3,6})\b/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

const DATE = /\b(\d{1,2})(?:([-/])(\d{1,2})\2|[-/ ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/ ]?)(\d{4}|\d{2})\b/gi;

function readDate(text: string, now: Date): string | null {
  for (const [, d, , number, name, y] of text.matchAll(DATE)) {
    const day = Number(d);
    const month = number ? Number(number) : MONTHS.indexOf(name!.toLowerCase()) + 1;
    const year = y!.length === 2 ? 2000 + Number(y) : Number(y);
    const date = new Date(year, month - 1, day);
    // A wrong guess would hide the entry in another year.
    const isLikely = date.getMonth() === month - 1 && date <= now && now.getTime() - date.getTime() < 400 * 86_400_000;
    if (isLikely) return `${year}-${pad(month)}-${pad(day)}`;
  }
  return null;
}

const tidy = (name: string) =>
  name
    .replace(/@.*$/, '')
    .replace(/\b(pvt|private|ltd|limited|india|payments?|upi|ref|no|on)\b.*$/i, '')
    .replace(/[^\p{L}\p{N}&' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\p{L}/gu, c => c.toUpperCase())
    .slice(0, 40);

function readPayee(text: string, type: BankMessage['type']): string | null {
  const ways = type === 'expense'
    ? [/\bto\s+(?:vpa\s+)?([\w.\-]+@\w+)/i, /;\s*([A-Z][\w .&'-]{2,40}?)\s+credited\b/, /\b(?:trf to|transfer to|paid to|sent to|to)\s+([A-Z][\w .&'*-]{2,40}?)(?=\s+(?:on|via|ref|upi|from|using|dt|avl|refno|for)\b|[.,;(\n]|$)/i, /\bat\s+([A-Z][\w .&'*-]{2,40}?)(?=\s+(?:on|via|ref|avl|using|dt)\b|[.,;(\n]|$)/i, /\bInfo:?\s*(?:UPI[-/ ])?([\w .&'*-]{3,40})/i]
    : [/\bfrom\s+(?:vpa\s+)?([\w.\-]+@\w+)/i, /\b(?:from|by)\s+([A-Z][\w .&'*-]{2,40}?)(?=\s+(?:on|via|ref|upi|avl|refno|dt)\b|[.,;(\n]|$)/i];
  for (const way of ways) {
    const name = tidy(text.match(way)?.[1] ?? '');
    if (name.length > 2 && !/^(a c|ac|your|account|card|bank|\d+)\b/i.test(name)) return name;
  }
  return null;
}

/** Null when the text is not a bank message about money that moved. */
export function readBankMessage(text: string, now: Date): BankMessage | null {
  const lower = text.toLowerCase();
  if (NOT_MONEY.test(lower)) return null;
  const out = lower.search(OUT);
  const into = lower.search(IN);
  if (out === -1 && into === -1) return null;
  // People write "paid Rs 200" too. Banks also name the account, a reference or a balance.
  if (!ACCOUNT.test(text) && !/\b(upi ref|refno|ref no|vpa|avl bal|avbl|imps|neft)\b/i.test(text)) return null;
  // The balance is an amount too, so the first one is the payment.
  const amount = [...text.matchAll(AMOUNT)][0] ?? text.match(/\bdebited by\s+([\d,]+(?:\.\d{1,2})?)/i) ?? text.match(/\bcredited by\s+([\d,]+(?:\.\d{1,2})?)/i);
  const paise = amount ? Math.round(Number(amount[1]!.replace(/,/g, '')) * 100) : 0;
  if (!paise) return null;
  // "Your a/c is debited … and Ravi credited": the first word is about this account.
  const type = into === -1 || (out !== -1 && out < into) ? 'expense' : 'income';
  const payee = readPayee(text, type);
  return {
    type,
    amount: paise,
    payee,
    category: type === 'expense' ? categorise(payee ?? '') : null,
    ending: text.match(ACCOUNT)?.[1] ?? null,
    bank: BANKS.find(b => b.names.some(n => new RegExp(`\\b${n}`, 'i').test(lower)))?.bank ?? null,
    isCard: /\bcredit card\b|\bcard\b(?!.*\bdebit card\b)/i.test(text) && !/\ba\/c\b/i.test(text),
    date: readDate(text, now),
  };
}

/** The same shape a typed sentence gives, so that both are checked on one card. */
export function entryFromMessage(m: BankMessage, accounts: ParserAccount[], now: Date): Entry {
  const phrase = m.ending ? `${m.isCard ? 'card' : 'account'} ending ${m.ending}` : null;
  const known = phrase ? accounts.filter(a => a.aliases?.includes(phrase)) : [];
  const fits = accounts.filter(a => (a.type === 'credit') === m.isCard && a.type !== 'cash' && (!m.bank || a.bank === m.bank));
  const bank = m.bank ?? '';
  const id = known[0]?.id ?? (fits.length === 1 && m.bank ? fits[0]!.id : null);
  return {
    type: m.type,
    item: m.payee ?? (m.type === 'expense' ? '' : 'Money received'),
    payee: m.payee,
    amount: m.amount,
    math: null,
    approx: false,
    category: m.category,
    account: {
      id,
      options: id ? [] : fits.map(a => a.id),
      create: id || fits.length || !bank ? [] : [{ bank, type: m.isCard ? 'credit' : 'bank', name: `${bank} ${m.isCard ? 'Credit Card' : 'Savings'}` }],
      phrase: id ? null : phrase,
      fromHabit: false,
    },
    toAccount: null,
    date: m.date ?? `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    dateIsGuess: false,
  };
}
