export type AccountType = 'bank' | 'credit' | 'cash' | 'wallet' | 'investment' | 'loan';

export type ParserAccount = {
  id: string;
  name: string;
  type: AccountType;
  /** Canonical bank name from BANKS, when the account belongs to one. */
  bank?: string;
  /** Other phrases the user says for this account, lower case. */
  aliases?: string[];
};

/** What the user did last time they logged an item with this name. */
export type Habit = { category?: string; accountId?: string };

export type ParseOptions = {
  now: Date;
  accounts: ParserAccount[];
  /** Keyed by lower-case item name. */
  habits?: ReadonlyMap<string, Habit>;
};

/** An account the sentence names that the user has not added yet. */
export type NewAccount = { bank: string; type: AccountType; name: string };

export type AccountReading = {
  id: string | null;
  /** Accounts that fit the words, when more than one does. */
  options: string[];
  /** Accounts to offer to create, when none fits. */
  create: NewAccount[];
  /** The words that named the account, such as "sbi card". */
  phrase: string | null;
  /** True when nothing was said and this comes from an earlier log. */
  fromHabit: boolean;
};

export type EntryType = 'expense' | 'income' | 'refund' | 'transfer';

export type Entry = {
  type: EntryType;
  item: string;
  payee: string | null;
  /** Integer paise. Always positive; the type carries the direction. */
  amount: number | null;
  /** How the amount was worked out, such as "2 × 180". */
  math: string | null;
  approx: boolean;
  category: string | null;
  account: AccountReading;
  /** Where the money went. Only set for transfers. */
  toAccount: AccountReading | null;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local clock time, HH:MM. */
  time: string;
  /** "Last week" and similar, where the day is our guess. */
  dateIsGuess: boolean;
};

export type MarkRole = 'amount' | 'item' | 'account' | 'when';

/** A range of the original sentence and what it was read as. */
export type Mark = { start: number; end: number; role: MarkRole };

export type ParsedLog = {
  entries: Entry[];
  marks: Mark[];
  /** The sentence says the purchase did not happen. */
  negated: boolean;
};
