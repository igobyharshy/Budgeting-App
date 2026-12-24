import type { Account, Log, LogDraft } from '../engine';
import type { Entry, EntryType } from '../parser/types';
import { paiseToText, textToPaise } from './format';

/** An entry while it is being checked. Any field can still be missing. */
export type Fields = {
  type: EntryType;
  item: string;
  payee: string | null;
  amountText: string;
  category: string | null;
  accountId: string | null;
  toAccountId: string | null;
  date: string;
  time: string | null;
};

export type Problem = 'amount' | 'item' | 'account' | 'toAccount';

export const fieldsFromEntry = (e: Entry): Fields => ({
  type: e.type,
  item: e.item,
  payee: e.payee,
  amountText: paiseToText(e.amount),
  category: e.category,
  accountId: e.account.id,
  toAccountId: e.toAccount?.id ?? null,
  date: e.date,
  time: e.time,
});

export const fieldsFromLog = (l: Log): Fields => ({ ...l, amountText: paiseToText(l.amount) });

export function problemsIn(f: Fields): Problem[] {
  const problems: Problem[] = [];
  if (textToPaise(f.amountText) === null) problems.push('amount');
  if (!f.item.trim() && f.type !== 'transfer') problems.push('item');
  if (!f.accountId) problems.push('account');
  if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) problems.push('toAccount');
  return problems;
}

/** Call only when `problemsIn` finds nothing. */
export const toDraft = (f: Fields): LogDraft => ({
  type: f.type,
  item: f.item.trim(),
  payee: f.type === 'transfer' ? null : f.payee,
  amount: textToPaise(f.amountText)!,
  category: f.type === 'transfer' || f.type === 'income' ? null : f.category,
  accountId: f.accountId!,
  toAccountId: f.type === 'transfer' ? f.toAccountId : null,
  date: f.date,
  time: f.time,
});

/** The shop or person, unless the item already says it. */
export const otherParty = ({ item, payee }: { item: string; payee: string | null }) =>
  payee && !item.toLowerCase().includes(payee.toLowerCase()) ? payee : null;

export const accountName = (accounts: Account[], id: string | null) =>
  accounts.find(a => a.id === id)?.name ?? 'Closed account';
