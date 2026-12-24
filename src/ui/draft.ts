import type { Account, Log, LogDraft } from '../engine/types';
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
  billId: string | null;
};

export type Problem = 'amount' | 'item' | 'account' | 'toAccount';

export const fieldsFromEntry = (e: Entry, category: string | null): Fields => ({
  type: e.type,
  item: e.item,
  payee: e.payee,
  amountText: paiseToText(e.amount),
  category,
  accountId: e.account.id,
  toAccountId: e.toAccount?.id ?? null,
  date: e.date,
  time: e.time,
  billId: null,
});

export const fieldsFromLog = (l: Log): Fields => ({
  type: l.type, item: l.item, payee: l.payee, amountText: paiseToText(l.amount), category: l.category,
  accountId: l.accountId, toAccountId: l.toAccountId, date: l.date, time: l.time, billId: l.billId ?? null,
});

export function problemsIn(f: Fields): Problem[] {
  const problems: Problem[] = [];
  if (textToPaise(f.amountText) === null) problems.push('amount');
  if (!f.item.trim() && f.type !== 'transfer') problems.push('item');
  if (!f.accountId) problems.push('account');
  if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) problems.push('toAccount');
  return problems;
}

const isOff = (accounts: Account[], id: string | null) => accounts.find(a => a.id === id)?.offBudget ?? false;

/** Whether a category means anything here: only for money that leaves or returns to the budget. */
export function takesCategory(f: Pick<Fields, 'type' | 'accountId' | 'toAccountId'>, accounts: Account[]): boolean {
  if (f.type === 'income') return false;
  if (f.type === 'transfer') return !isOff(accounts, f.accountId) && isOff(accounts, f.toAccountId);
  return !isOff(accounts, f.accountId);
}

/** Call only when `problemsIn` finds nothing. */
export const toDraft = (f: Fields, accounts: Account[]): LogDraft => ({
  type: f.type,
  item: f.item.trim(),
  payee: f.type === 'transfer' ? null : f.payee,
  amount: textToPaise(f.amountText)!,
  category: takesCategory(f, accounts) ? f.category : null,
  accountId: f.accountId!,
  toAccountId: f.type === 'transfer' ? f.toAccountId : null,
  date: f.date,
  time: f.time,
  billId: f.billId,
});

/** The shop or person, unless the item already says it. */
export const otherParty = ({ item, payee }: { item: string; payee: string | null }) =>
  payee && !item.toLowerCase().includes(payee.toLowerCase()) ? payee : null;
