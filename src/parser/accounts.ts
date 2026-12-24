import type { AccountReading, AccountType, NewAccount, ParserAccount } from './types';
import type { Token } from './tokenize';
import { BANKS, CASH_WORDS, KIND_WORDS, UPI_WORDS } from './vocabulary';

export type AccountMention = {
  at: number;
  end: number;
  /** Which side of the payment the words before it put it on. */
  side: 'from' | 'to' | null;
  type: AccountType | null;
  reading: AccountReading;
};

const TYPE_LABEL: Record<AccountType, string> = {
  bank: 'Savings',
  credit: 'Credit Card',
  wallet: 'Wallet',
  investment: 'Investment',
  loan: 'Loan',
  cash: 'Cash',
};

export const unknownAccount = (): AccountReading => ({
  id: null, options: [], create: [], phrase: null, fromHabit: false,
});

const FROM_WORDS = new Set(['from', 'using', 'with', 'by', 'via', 'through', 'on', 'use']);
const TO_WORDS = new Set(['to', 'into', 'in', 'towards']);
const SKIP_WORDS = new Set(['my', 'the', 'our', 'mere', 'apne', 'a']);

function newAccount(bank: string, type: AccountType): NewAccount {
  return { bank, type, name: `${bank} ${TYPE_LABEL[type]}` };
}

/** Finds account phrases and claims their tokens. */
export function findAccounts(tokens: Token[], accounts: ParserAccount[]): AccountMention[] {
  const found: AccountMention[] = [];
  const word = (i: number) => (tokens[i]?.role === null ? tokens[i]!.lower : '');
  const phraseAt = (i: number, phrase: string) => {
    const words = phrase.toLowerCase().split(/\s+/);
    return words.every((w, k) => word(i + k) === w) ? words.length : 0;
  };
  const longest = <T>(i: number, entries: [string, T][]) => {
    let best: { length: number; value: T } | null = null;
    for (const [phrase, value] of entries) {
      const length = phrase ? phraseAt(i, phrase) : 0;
      if (length && length > (best?.length ?? 0)) best = { length, value };
    }
    return best;
  };

  const named = accounts
    .filter(a => a.type !== 'cash')
    .flatMap(a => [a.name, ...(a.aliases ?? [])].map(p => [p, a] as [string, ParserAccount]));
  const banks = BANKS.flatMap(b => b.names.map(n => [n, b.bank] as [string, string]));

  const upiAt = tokens.findIndex((_, i) => UPI_WORDS.some(u => phraseAt(i, u)));
  const usesUpi = upiAt !== -1;

  const sideOf = (i: number) => {
    let k = i - 1;
    while (k >= 0 && SKIP_WORDS.has(tokens[k]!.lower)) k--;
    const w = tokens[k]?.lower ?? '';
    // "HDFC se" and "HDFC ko" put the word after the account instead.
    return TO_WORDS.has(w) ? 'to' : FROM_WORDS.has(w) ? 'from' : null;
  };
  const claim = (from: number, to: number, type: AccountType | null, reading: AccountReading) => {
    for (let k = from; k < to; k++) tokens[k]!.role = 'account';
    const after = tokens[to]?.lower;
    const side = after === 'se' ? 'from' : after === 'mein' || after === 'ko' ? 'to' : sideOf(from);
    found.push({ at: from, end: to, side, type, reading });
  };
  const known = (a: ParserAccount): AccountReading => ({ ...unknownAccount(), id: a.id });
  const choose = (options: ParserAccount[], phrase: string, create: NewAccount[]): AccountReading =>
    options.length === 1
      ? known(options[0]!)
      : { ...unknownAccount(), options: options.map(a => a.id), create: options.length ? [] : create, phrase };
  /** Card, savings and similar words after a bank name, and "ending 1234". */
  const readKinds = (i: number) => {
    let type: AccountType | null = null;
    let j = i;
    let digits: string | null = null;
    let isAccount = false;
    while (j < tokens.length) {
      const w = word(j);
      if (Object.hasOwn(KIND_WORDS, w)) {
        type ??= KIND_WORDS[w]!;
        isAccount ||= w === 'account' || w === 'acc';
        j++;
      } else if ((w === 'ending' || w === 'number') && tokens[j + 1]) {
        const at = ['in', 'with'].includes(word(j + 1)) ? j + 2 : j + 1;
        if (tokens[at]?.kind !== 'number') break;
        digits = tokens[at]!.text;
        j = at + 1;
      } else break;
    }
    // "HDFC account" is the bank account, never the card.
    return { type: type ?? (isAccount ? ('bank' as const) : null), end: j, digits };
  };

  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i]!.role !== null) continue;

    if (CASH_WORDS.has(word(i))) {
      const cash = accounts.find(a => a.type === 'cash');
      claim(i, i + 1, 'cash', cash ? known(cash) : { ...unknownAccount(), create: [{ bank: '', type: 'cash', name: 'Cash' }] });
      continue;
    }

    const bank = longest(i, banks);
    const nickname = longest(i, named);
    const kinds = bank ? readKinds(i + bank.length) : null;
    // The user's own names win, unless more words follow that change the meaning.
    // "HDFC upi" is the bank account even if plain "HDFC" has come to mean the card.
    const isWrongForUpi = usesUpi && bank && nickname?.value.type === 'credit';
    if (nickname && !isWrongForUpi && (!kinds || i + nickname.length >= kinds.end)) {
      claim(i, i + nickname.length, nickname.value.type, known(nickname.value));
      continue;
    }
    if (bank && kinds) {
      let start = i;
      let type = kinds.type;
      // "credit card of SBI"
      let k = i - 1;
      if (['of', 'from'].includes(word(k))) k--;
      if (word(k) === 'card' || word(k) === 'account') {
        const before = word(k - 1);
        if (Object.hasOwn(KIND_WORDS, before)) {
          type ??= KIND_WORDS[before]!;
          start = k - 1;
        }
      }
      const ofBank = accounts.filter(a => a.bank === bank.value);
      const wanted = type ?? (usesUpi ? 'bank' : null);
      let options = wanted ? ofBank.filter(a => a.type === wanted) : ofBank;
      if (kinds.digits) {
        const byDigits = options.filter(a => [a.name, ...(a.aliases ?? [])].some(n => n.includes(kinds.digits!)));
        if (byDigits.length) options = byDigits;
      }
      const create = (wanted ? [wanted] : (['bank', 'credit'] as const)).map(t => newAccount(bank.value, t));
      const phrase = tokens.slice(start, kinds.end).map(t => t.lower).join(' ');
      claim(start, kinds.end, wanted, choose(options, phrase, create));
      i = kinds.end - 1;
      continue;
    }

    // "credit card" or "savings account" with no bank name.
    const isCard = word(i + 1) === 'card' || word(i + 1) === 'account' || word(i + 1) === 'acc';
    const kind = KIND_WORDS[word(i)];
    if (kind && isCard) {
      const phrase = `${word(i)} ${word(i + 1)}`;
      claim(i, i + 2, kind, choose(accounts.filter(a => a.type === kind), phrase, []));
      i++;
    } else if (word(i) === 'card' && word(i + 1) !== 'bill') {
      const cards = accounts.filter(a => a.type === 'credit');
      claim(i, i + 1, null, choose(cards.length ? cards : accounts.filter(a => a.type === 'bank'), 'card', []));
    }
  }

  const upi = usesUpi ? longest(upiAt, UPI_WORDS.map(u => [u, u] as [string, string])) : null;
  if (upi) {
    const phrase = upi.value;
    // An account nicknamed "gpay" has already been claimed above.
    if (tokens[upiAt]!.role === null) {
      const isAlone = found.length === 0;
      if (isAlone) claim(upiAt, upiAt + upi.length, 'bank', choose(accounts.filter(a => a.type === 'bank'), phrase, []));
      else for (let k = upiAt; k < upiAt + upi.length; k++) tokens[k]!.role = 'account';
    }
  }
  return found.sort((a, b) => a.at - b.at);
}
