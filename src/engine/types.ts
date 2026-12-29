import type { AccountType, EntryType, ParserAccount } from '../parser/types';

export type Account = ParserAccount & {
  aliases: string[];
  balance: number;
  /** Investments and loans: counted in net worth, kept out of the budget. */
  offBudget: boolean;
  closed: boolean;
};

/** One line in the log, in the shape the screens use. */
export type LogDraft = {
  type: EntryType;
  item: string;
  payee: string | null;
  /** Integer paise, always positive. */
  amount: number;
  /** Category id. For a transfer, only when it leaves the budget. */
  category: string | null;
  accountId: string;
  /** Only for transfers. */
  toAccountId: string | null;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, or null for transactions that did not come from this app. */
  time: string | null;
  /** The bill this pays, when it pays one. */
  billId?: string | null;
};

export type Log = LogDraft & {
  id: string;
  /**
   * What this does to its category's money, in signed paise. Zero for moves
   * inside the budget and for anything in an account outside it.
   */
  effect: number;
  /** Counts in the budget but has no category yet. */
  needsCategory: boolean;
  /** A reconcile adjustment. Changes a balance without being income or spending. */
  isAdjustment: boolean;
};

export type NewAccountInput = { name: string; type: AccountType; bank?: string; /** Signed paise. */ balance?: number };

export type Category = {
  id: string;
  name: string;
  groupId: string;
  hidden: boolean;
  /** The built-in category this started as, so the parser still finds it after a rename. */
  key: string | null;
  icon: string;
  hue: number;
};

export type Group = { id: string; name: string; hidden: boolean; categories: Category[] };

export type Target =
  /** Add this much every month. */
  | { kind: 'monthly'; amount: number }
  /** Top the category back up to this much every month. */
  | { kind: 'refill'; amount: number }
  /** Have this much by a month, once or every year. */
  | { kind: 'by'; amount: number; month: string; yearly: boolean }
  /** Enough for the bills in this category. */
  | { kind: 'bills'; billIds: string[] }
  /** Set in Actual, in a form this app does not edit. */
  | { kind: 'other' };

export type CategoryMonth = Category & {
  budgeted: number;
  /** Signed: money out is negative. */
  spent: number;
  balance: number;
  carriesOverspending: boolean;
  target: Target | null;
  /** What the target asks for this month in total, or null without a target. */
  needed: number | null;
};

export type GroupMonth = Omit<Group, 'categories'> & {
  budgeted: number;
  spent: number;
  balance: number;
  categories: CategoryMonth[];
};

export type BudgetMonth = {
  month: string;
  /** Ready to assign. */
  toBudget: number;
  held: number;
  income: number;
  spent: number;
  budgeted: number;
  /** Zero or negative: taken from this month because last month overspent. */
  lastMonthOverspent: number;
  groups: GroupMonth[];
};

export type Assignment = { categoryId: string; amount: number };

export type Repeat = 'once' | 'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly';

export type BillDraft = {
  name: string;
  isIncome: boolean;
  /** Integer paise, always positive. */
  amount: number;
  /** The amount changes from time to time, such as electricity. */
  varies: boolean;
  repeat: Repeat;
  /** The first or next date, YYYY-MM-DD. */
  date: string;
  accountId: string;
  category: string | null;
  /** Logs itself on the day. */
  auto: boolean;
};

export type Bill = BillDraft & { id: string; nextDate: string; done: boolean };
