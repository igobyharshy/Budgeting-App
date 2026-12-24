import type { AccountType, EntryType, ParserAccount } from '../parser/types';

export type Account = ParserAccount & { aliases: string[]; balance: number };

/** One line in the log, in the shape the screens use. */
export type LogDraft = {
  type: EntryType;
  item: string;
  payee: string | null;
  /** Integer paise, always positive. */
  amount: number;
  category: string | null;
  accountId: string;
  /** Only for transfers. */
  toAccountId: string | null;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, or null for transactions that did not come from this app. */
  time: string | null;
};

export type Log = LogDraft & { id: string };

export type NewAccountInput = { name: string; type: AccountType; bank?: string };
