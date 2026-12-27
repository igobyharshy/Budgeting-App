import { findAccounts, unknownAccount } from './accounts';
import type { AccountMention } from './accounts';
import { tokenize } from './tokenize';
import type { Token } from './tokenize';
import type { AccountReading, Entry, EntryType, Mark, ParsedLog, ParseOptions } from './types';
import {
  APPROX_WORDS,
  EXTRA_WORDS,
  FILLER,
  INCOME_CATEGORY,
  INCOME_WORDS,
  LEG_WORDS,
  MERCHANTS,
  NUMBERED_NAMES,
  PRICE_CUES,
  REFUND_WORDS,
  SEPARATORS,
  UNITS,
  categorise,
} from './vocabulary';
import { findWhen, mentionsFor, resolveWhen } from './when';

type Amount = { at: number; end: number; value: number; math: string | null };
type Group = { parts: number[][]; amount: Amount | null; from: number; to: number };

const TIMES = new Set(['x', '×', '*']);
const ARTICLES = new Set(['the', 'a', 'an', 'my', 'our']);

const toPaise = (rupees: number) => Math.round(rupees * 100);
const show = (n: number) => String(Math.round(n * 100) / 100);

/** A working view of the sentence that skips tokens already claimed. */
class Sentence {
  constructor(readonly tokens: Token[]) {}
  lower = (i: number) => this.tokens[i]?.lower ?? '';
  isOpen = (i: number) => this.tokens[i]?.role === null;
  isSeparator = (i: number) => this.isOpen(i) && SEPARATORS.has(this.lower(i));
  isNumber = (i: number) => this.isOpen(i) && this.tokens[i]!.kind === 'number';
  /** A word that says something about what was bought. */
  isContent = (i: number) =>
    this.isOpen(i) && this.tokens[i]!.kind === 'word' && !FILLER.has(this.lower(i)) && !SEPARATORS.has(this.lower(i));
  hasCurrency = (i: number) => this.tokens[i - 1]?.kind === 'currency' || this.tokens[i + 1]?.kind === 'currency';
  /** The first token after the number at `i` and its currency word. */
  afterMoney = (i: number) => (this.tokens[i + 1]?.kind === 'currency' ? i + 2 : i + 1);
  beforeMoney = (i: number) => (this.tokens[i - 1]?.kind === 'currency' ? i - 2 : i - 1);
  drop = (i: number) => {
    this.tokens[i]!.role = 'dropped';
  };
  numbers = () => this.tokens.flatMap((_, i) => (this.isNumber(i) ? [i] : []));
  has = (words: ReadonlySet<string>) => this.tokens.some(t => words.has(t.lower));
  text = () => this.tokens.map(t => t.lower).join(' ');
}

/** Drops "didn't buy the shoes for 2000", up to a following "but". */
function dropNegated(s: Sentence): boolean {
  const { tokens } = s;
  for (let i = 0; i < tokens.length; i++) {
    const w = s.lower(i);
    const isNot = ["didn't", 'didnt', "haven't", 'never', 'almost', 'nearly'].includes(w) || (w === 'not' && s.lower(i - 1) === 'did');
    const verb = s.lower(i + 1);
    if (!isNot || !/^(buy|bought|pay|paid|spend|spent|purchased?|get|got|order(ed)?|take|took)$/.test(verb)) continue;
    const but = tokens.findIndex((t, k) => k > i && (t.lower === 'but' || t.lower === 'instead'));
    const end = but === -1 ? tokens.length : but + 1;
    for (let k = 0; k < end; k++) s.drop(k);
    return but === -1;
  }
  return false;
}

/** Decides which numbers are prices, and works out sums the sentence describes. */
function findAmounts(s: Sentence): Amount[] {
  const { tokens } = s;
  const claimName = (i: number) => {
    tokens[i]!.role = 'name';
  };

  // Numbers that belong to a name or a unit.
  for (const i of s.numbers()) {
    if (tokens[i]!.value === 0) s.drop(i);
    else if (s.hasCurrency(i)) continue;
    else if (UNITS.has(s.lower(i + 1))) s.drop(i);
    else if (NUMBERED_NAMES.has(s.lower(i - 1))) claimName(i);
  }

  // "300 not 350", and "350, sorry, 300".
  for (const i of s.numbers()) if (['not', 'nahi'].includes(s.lower(s.beforeMoney(i)))) s.drop(i);
  const spoken = s.numbers();
  for (let k = 1; k < spoken.length; k++) {
    const [a, b] = [spoken[k - 1]!, spoken[k]!];
    const between = tokens.slice(a + 1, b);
    const fixes = between.some((t, x) =>
      ['actually', 'sorry', 'no', 'wait', 'rather', 'correction'].includes(t.lower) ||
      (t.lower === 'mean' && between[x - 1]?.lower === 'i') ||
      (t.lower === 'that' && between[x - 1]?.lower === 'make'),
    );
    const isBare = !tokens.some((_, x) => x > a && x < b && s.isContent(x));
    if (fixes && isBare) s.drop(a);
  }

  // Small counts: "2 coffees", "12 eggs".
  const quantities = new Map<number, number>();
  const candidates = s.numbers();
  for (const i of candidates) {
    const { value } = tokens[i]!;
    if (s.hasCurrency(i) || !Number.isInteger(value) || value > 50 || !s.isContent(i + 1)) continue;
    if (TIMES.has(s.lower(i + 1))) continue;
    const previous = s.lower(i - 1);
    const cued = PRICE_CUES.has(previous) && i > 0;
    const isPlural = s.lower(i + 1).endsWith('s');
    const priceFollows = candidates.some(x => x > i);
    if ((value < 10 && !cued) || (isPlural && priceFollows && !s.isContent(i - 1))) {
      quantities.set(i, value);
      s.drop(i);
    }
  }

  // A number wedged inside a name, when the same clause also gives a clear price.
  const clause = (i: number) => {
    let from = i;
    let to = i;
    while (from > 0 && !s.isSeparator(from - 1)) from--;
    while (to < tokens.length && !s.isSeparator(to)) to++;
    return { from, to };
  };
  const isClear = (i: number) => s.hasCurrency(i) || PRICE_CUES.has(s.lower(i - 1));
  for (const i of s.numbers()) {
    if (isClear(i) || !s.isContent(i - 1) || !s.isContent(i + 1)) continue;
    const { from, to } = clause(i);
    const twoThings = categorise(s.lower(i - 1)) && categorise(s.lower(i + 1));
    if (!twoThings && s.numbers().some(x => x !== i && x >= from && x < to && isClear(x))) claimName(i);
  }

  let amounts: Amount[] = s.numbers().map(i => ({ at: i, end: i + 1, value: tokens[i]!.value, math: null }));
  const remove = (a: Amount) => {
    s.drop(a.at);
    amounts = amounts.filter(x => x !== a);
  };

  // "3 x 40"
  for (let k = 0; k + 1 < amounts.length; k++) {
    const [a, b] = [amounts[k]!, amounts[k + 1]!];
    if (b.at === a.at + 2 && TIMES.has(s.lower(a.at + 1))) {
      s.drop(a.at + 1);
      Object.assign(a, { end: b.end, math: `${show(a.value)} × ${show(b.value)}`, value: a.value * b.value });
      remove(b);
    }
  }

  // "2 coffees 180 each"
  for (const a of amounts) {
    const after = s.afterMoney(a.at);
    const isEach = ['each', 'apiece', 'per'].includes(s.lower(after));
    if (!isEach) continue;
    const previous = amounts.filter(x => x.at < a.at).at(-1)?.at ?? -1;
    const count = [...quantities].filter(([i]) => i > previous && i < a.at).at(-1)?.[1];
    if (s.lower(after) === 'per' && s.isContent(after + 1)) s.drop(after + 1);
    s.drop(after);
    if (count) Object.assign(a, { value: a.value * count, math: `${count} × ${show(a.value)}` });
  }

  // "my share was 425"
  const share = amounts.find(a => {
    for (let k = s.beforeMoney(a.at); k >= 0 && k > a.at - 5; k--) {
      if (['share', 'hissa'].includes(s.lower(k))) return true;
      if (!FILLER.has(s.lower(k))) return false;
    }
    return false;
  });
  if (share) for (const a of [...amounts]) if (a !== share) remove(a);

  // "456 with 100 off so paid 356", "500 but got 50 back"
  for (const a of [...amounts]) {
    if (!amounts.includes(a)) continue;
    const after = s.lower(s.afterMoney(a.at));
    const isDiscount = ['off', 'discount'].includes(after);
    const isReturned = ['back', 'wapas', 'returned'].includes(after);
    if (!isDiscount && !isReturned) continue;
    const before = amounts.filter(x => x.at < a.at).at(-1);
    const later = amounts.find(x => x.at > a.at);
    const paid = later && tokens.slice(a.at, later.at).some(t => ['paid', 'pay', 'final', 'finally', 'after'].includes(t.lower));
    if (isDiscount && paid && before) {
      s.drop(s.afterMoney(a.at));
      remove(before);
      remove(a);
    } else if (before && before.value > a.value && !LEG_WORDS.has(s.lower(a.at - 1))) {
      const isLeg = isReturned && tokens.some(t => t.lower === 'going');
      if (isLeg) continue;
      s.drop(s.afterMoney(a.at));
      before.math = `${before.math ?? show(before.value)} − ${show(a.value)} ${isDiscount ? 'off' : 'back'}`;
      before.value -= a.value;
      remove(a);
    }
  }

  // "total 340", unless the parts already add up to it.
  if (amounts.length > 1) {
    const total = amounts.find(a => {
      if (/^(total|altogether|overall)$/.test(s.lower(s.afterMoney(a.at)))) return true;
      if (s.lower(s.afterMoney(a.at)) === 'in' && s.lower(s.afterMoney(a.at) + 1) === 'total') return true;
      for (let k = s.beforeMoney(a.at); k >= 0 && k > a.at - 4; k--) {
        if (/^(total|altogether|overall)$/.test(s.lower(k))) return true;
        if (!['was', 'is', 'of', 'to', 'came', ':', '='].includes(s.lower(k))) return false;
      }
      return false;
    });
    if (total) {
      const others = amounts.filter(a => a !== total);
      const sum = others.reduce((n, a) => n + a.value, 0);
      if (toPaise(sum) === toPaise(total.value)) remove(total);
      else others.forEach(remove);
    }
  }

  // "I owe him half", "split 3 ways"
  const text = s.text();
  const ways =
    text.match(/\b(?:split|divided)\b.*?\b(\d+) ways\b/) ?? text.match(/\b(?:split|divided) (?:it )?(?:between|among|amongst|by) (\d+)\b/);
  if (ways) {
    const people = Number(ways[1]);
    const count = amounts.find(a => a.value === people);
    if (count && amounts.length > 1) remove(count);
    if (people > 1) for (const a of amounts) Object.assign(a, { math: `${show(a.value)} ÷ ${people}`, value: a.value / people });
  } else if (/\b(owe\w* (\w+ )?half|my half|pa(y|id) half|split (it )?(in )?half|half (each|share))\b/.test(text)) {
    for (const a of amounts) Object.assign(a, { math: `half of ${show(a.value)}`, value: a.value / 2 });
  }

  for (const a of amounts) for (let k = a.at; k < a.end; k++) tokens[k]!.role = 'amount';
  return amounts;
}

/** Pairs each amount with the words that belong to it. */
function groupWords(s: Sentence, amounts: Amount[]): Group[] {
  const { tokens } = s;
  // "dinner with Amit and Priya" is one thing, so that "and" does not split it.
  const joins = new Set<number>();
  for (let i = 1; i < tokens.length; i++) {
    if (!['and', '&'].includes(s.lower(i)) || !s.isContent(i + 1)) continue;
    let k = i - 1;
    while (k > 0 && s.isContent(k)) k--;
    if (s.lower(k) === 'with' && k > 0 && s.isContent(k + 1) && s.isContent(k - 1)) joins.add(i);
  }

  const clauses: { from: number; to: number }[] = [];
  let from = 0;
  for (let i = 0; i <= tokens.length; i++) {
    if (i === tokens.length || (s.isSeparator(i) && !joins.has(i))) {
      if (i > from) clauses.push({ from, to: i });
      from = i + 1;
    }
  }

  const wordsIn = (a: number, b: number) => {
    const words: number[] = [];
    for (let i = a; i < b; i++) {
      const isJoin = joins.has(i);
      const isPreposition = ['with', 'for', 'to', 'of', 'from'].includes(s.lower(i)) && s.isOpen(i);
      if (s.isContent(i) || tokens[i]!.role === 'name' || isJoin || isPreposition) words.push(i);
    }
    return words.some(i => s.isContent(i) || tokens[i]!.role === 'name') ? words : [];
  };

  const groups: Group[] = [];
  let waiting: number[][] = [];
  let waitingFrom = 0;
  let amountFirst = false;
  for (const { from: a, to: b } of clauses) {
    const mine = amounts.filter(x => x.at >= a && x.at < b);
    if (!mine.length) {
      const words = wordsIn(a, b);
      if (!words.length) continue;
      const last = groups.at(-1);
      if (last && amountFirst) {
        last.parts.push(words);
        last.to = b;
      } else {
        if (!waiting.length) waitingFrom = a;
        waiting.push(words);
      }
      continue;
    }
    const nameFirst = wordsIn(a, mine[0]!.at).length > 0;
    mine.forEach((amount, k) => {
      const start = k === 0 ? a : nameFirst ? mine[k - 1]!.end : amount.at;
      const end = k === mine.length - 1 ? b : nameFirst ? amount.end : mine[k + 1]!.at;
      const words = wordsIn(start, end);
      const parts = words.length ? [words] : [];
      if (k === 0 && waiting.length) {
        groups.push({ parts: [...waiting, ...parts], amount, from: waitingFrom, to: end });
        waiting = [];
      } else groups.push({ parts, amount, from: start, to: end });
    });
    amountFirst = !nameFirst && wordsIn(mine[0]!.end, b).length > 0;
  }
  if (waiting.length) {
    const last = groups.at(-1);
    if (last) {
      last.parts.push(...waiting);
      last.to = tokens.length;
    } else groups.push({ parts: waiting, amount: null, from: waitingFrom, to: tokens.length });
  }

  // "30 going and 30 coming back", "800 plus 50 tip": one expense, two numbers.
  const merged: Group[] = [];
  for (const g of groups) {
    const last = merged.at(-1);
    const words = g.parts.flat().filter(s.isContent).map(s.lower);
    const isRest = words.length > 0 && words.every(w => LEG_WORDS.has(w) || EXTRA_WORDS.has(w));
    if (last?.amount && g.amount && isRest) {
      last.amount.math = `${last.amount.math ?? show(last.amount.value)} + ${g.amount.math ?? show(g.amount.value)}`;
      last.amount.value += g.amount.value;
      last.to = g.to;
      for (const i of g.parts.flat()) s.drop(i);
    } else merged.push(g);
  }
  return merged;
}

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Reads one group's words into an item name and a payee. */
function nameGroup(s: Sentence, group: Group): { item: string; payee: string | null; used: number[] } {
  const { tokens } = s;
  const items: string[] = [];
  const used: number[] = [];
  let payee: string | null = null;

  for (const part of group.parts) {
    const words: number[] = [];
    const isWord = (i: number | undefined) => i !== undefined && (s.isContent(i) || tokens[i]!.role === 'name');
    for (let k = 0; k < part.length; k++) {
      const i = part[k]!;
      const next = part[k + 1];
      const isAdjacent = next !== undefined && tokens.slice(i + 1, next).every(t => ARTICLES.has(t.lower));
      const leads = isAdjacent && isWord(next);
      if (isWord(i)) {
        const before = s.lower(i - 1);
        // "at Saravana Bhavan", "to Sharma ji", "from Myntra", "on Swiggy"
        const isTrip = words.length > 0 && categorise(words.map(w => s.lower(w)).join(' ')) === 'Transport';
        const names =
          (before === 'at' && tokens[i - 1]!.role === null) ||
          (before === 'on' && MERCHANTS.has(s.lower(i))) ||
          (before === 'from' && !isTrip) ||
          (before === 'to' && !isTrip);
        if (names && !payee) {
          const shop: number[] = [i];
          while (part[k + 1] === shop.at(-1)! + 1 && isWord(part[k + 1])) shop.push(part[++k]!);
          payee = shop.map(x => tokens[x]!.text).join(' ');
          used.push(...shop);
        } else words.push(i);
      } else if (['and', '&'].includes(s.lower(i))) words.push(i);
      else if (words.length && leads) {
        const w = s.lower(i);
        const isTrip = categorise(words.map(x => s.lower(x)).join(' ')) === 'Transport';
        if (['with', 'for', 'of'].includes(w) || isTrip) words.push(i);
      }
    }
    if (words.length) {
      items.push(words.map(i => tokens[i]!.text).join(' '));
      used.push(...words);
      payee ??= words.map(i => tokens[i]!).find(t => MERCHANTS.has(t.lower))?.text ?? null;
    }
  }
  const name = payee ? sentenceCase(payee) : null;
  return { item: sentenceCase(items.join(', ') || payee || ''), payee: name, used };
}

function readType(s: Sentence, accounts: AccountMention[], isCardBill: boolean): EntryType {
  const text = s.text();
  if (isCardBill) return 'transfer';
  if (/\b(withdrew|withdraw|withdrawn|withdrawal)\b/.test(text)) return 'transfer';
  if (/\b(transfer(red)?|moved?|deposit(ed)?|sent)\b/.test(text)) {
    const isDeposit = /\bdeposit(ed)?\b/.test(text);
    if (accounts.length >= 2 || (isDeposit && accounts.length === 1)) return 'transfer';
  }
  if (s.has(REFUND_WORDS)) return 'refund';
  if (s.has(INCOME_WORDS) || /\b(got paid|gave me|sent me|paid me)\b/.test(text)) return 'income';
  // "got 500 back from Ravi", "Ravi returned 500". Not "paid 500 but got 50 back", and not what the writer gives back.
  if (!/\b(paid|spent|bought|but)\b/.test(text) && (/\bgot\b.*\bback from\b/.test(text) || /^(?!(i|we|returned|gave|paid)\b)\w+ (returned|gave back|paid back)\b/.test(text))) return 'income';
  return 'expense';
}

export function parseLog(source: string, { now, accounts, habits }: ParseOptions): ParsedLog {
  const tokens = tokenize(source);
  const s = new Sentence(tokens);
  if (dropNegated(s)) return { entries: [], marks: [], negated: true };

  // Read before accounts are claimed: "paid HDFC credit card bill from SBI".
  const billAt = tokens.findIndex((t, i) => /^(bill|dues|outstanding)$/.test(t.lower) && ['card', 'cc'].includes(s.lower(i - 1)));
  const when = findWhen(tokens, now);
  const mentions = findAccounts(tokens, accounts);
  const type = readType(s, mentions, billAt !== -1);
  // Says which way the money went, not what it was for.
  tokens.forEach((t, i) => {
    if ((t.lower === 'back' && ['from', 'to'].includes(s.lower(i + 1))) || (t.lower === 'returned' && (i === 0 || type === 'income'))) s.drop(i);
  });
  const amounts = findAmounts(s);
  const approxAt = amounts.filter(a => APPROX_WORDS.has(s.lower(s.beforeMoney(a.at))));
  const groups = groupWords(s, amounts);
  if (!groups.length && (amounts.length || mentions.length) && tokens.length) {
    groups.push({ parts: [], amount: amounts[0] ?? null, from: 0, to: tokens.length });
  }

  const marks: Mark[] = [];
  const mark = (from: number, to: number, role: Mark['role']) =>
    marks.push({ start: tokens[from]!.start, end: tokens[to - 1]!.end, role });

  const entries: Entry[] = [];
  groups.forEach((group, index) => {
    let { item, payee, used } = nameGroup(s, group);
    // "Uber 220 yesterday and today 240": the second one is an Uber too.
    if (!item && entries.length) ({ item, payee } = entries.at(-1)!);
    for (const i of used) mark(i, i + 1, 'item');

    const from = index === 0 ? 0 : group.from;
    const time = resolveWhen(groups.length === 1 ? when : mentionsFor(when, from, group.to), now);
    const own = mentions.filter(m => m.at >= from && m.at < group.to);
    const nearby = own.length ? own : mentions.length === 1 ? mentions : mentions.filter(m => m.at >= group.to).slice(0, 1);
    const said = nearby.length ? nearby : mentions.slice(-1);

    let account: AccountReading = said[0]?.reading ?? unknownAccount();
    if (type === 'income') account = withoutCards(account, accounts);
    let toAccount: AccountReading | null = null;
    if (type === 'transfer') {
      ({ account, toAccount } = readTransfer(s, mentions, accounts, billAt !== -1));
      item = billAt !== -1 ? 'Credit card bill' : item;
    }
    if (!item && type === 'refund') item = 'Refund';

    const habit = habits?.get(item.toLowerCase());
    if (!said.length && type !== 'transfer') {
      const usual = accounts.find(a => a.id === habit?.accountId);
      if (usual) account = { ...unknownAccount(), id: usual.id, fromHabit: true };
      else if (accounts.length === 1) account = { ...unknownAccount(), id: accounts[0]!.id };
    }
    const learned = type === 'expense' || type === 'refund' ? habit?.category : null;
    entries.push({
      type,
      item,
      payee: type === 'transfer' ? null : payee,
      amount: group.amount ? toPaise(group.amount.value) || null : null,
      math: group.amount?.math ?? null,
      approx: group.amount !== null && approxAt.some(a => a.at === group.amount!.at),
      category:
        type === 'transfer' ? null
        : type === 'income' ? INCOME_CATEGORY
        : (learned ?? categorise(item) ?? (payee ? categorise(payee) : null)),
      account,
      toAccount,
      ...time,
    });
  });

  for (const a of amounts) {
    const isMoney = (i: number) => tokens[i]?.kind === 'currency';
    mark(isMoney(a.at - 1) ? a.at - 1 : a.at, isMoney(a.end) ? a.end + 1 : a.end, 'amount');
  }
  for (const m of mentions) mark(m.at, m.end, 'account');
  tokens.forEach((t, i) => t.role === 'when' && mark(i, i + 1, 'when'));
  return { entries, marks: joinMarks(marks, source), negated: false };
}

/** Salary, withdrawals and bill payments go through a bank account, so a card is not a choice. */
function withoutCards(reading: AccountReading, accounts: ParseOptions['accounts']): AccountReading {
  const options = reading.options.filter(id => accounts.find(a => a.id === id)?.type !== 'credit');
  const create = reading.create.filter(c => c.type !== 'credit');
  if (options.length === reading.options.length && create.length === reading.create.length) return reading;
  return options.length === 1 ? { ...unknownAccount(), id: options[0]! } : { ...reading, options, create };
}

function readTransfer(
  s: Sentence,
  mentions: AccountMention[],
  accounts: ParseOptions['accounts'],
  isCardBill: boolean,
): { account: AccountReading; toAccount: AccountReading } {
  const text = s.text();
  const cash = accounts.find(a => a.type === 'cash');
  const cashReading = cash ? { ...unknownAccount(), id: cash.id } : unknownAccount();
  const others = mentions.filter(m => m.type !== 'cash');

  if (isCardBill) {
    // In "credit card bill ... HDFC credit card" the first mention names no particular card.
    const cards = others.filter(m => m.type === 'credit');
    const card = cards.find(m => m.reading.id) ?? cards[0] ?? others.find(m => m.side !== 'from');
    const payer = mentions.find(m => m !== card && !(cards.includes(m) && !m.reading.id));
    return { account: withoutCards(payer?.reading ?? unknownAccount(), accounts), toAccount: card?.reading ?? unknownAccount() };
  }
  if (/\bwithdr[ae]w/.test(text)) return { account: withoutCards(others[0]?.reading ?? unknownAccount(), accounts), toAccount: cashReading };
  if (/\bdeposit(ed)?\b/.test(text)) return { account: cashReading, toAccount: withoutCards(others[0]?.reading ?? unknownAccount(), accounts) };
  const to = mentions.find(m => m.side === 'to') ?? mentions.filter(m => m.side !== 'from')[1] ?? mentions.at(-1);
  const from = mentions.find(m => m !== to);
  return { account: from?.reading ?? unknownAccount(), toAccount: to?.reading ?? unknownAccount() };
}

/** Joins neighbouring marks of one kind so a phrase is highlighted as a whole. */
function joinMarks(marks: Mark[], source: string): Mark[] {
  const out: Mark[] = [];
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && last.role === m.role && /^\s*$/.test(source.slice(last.end, m.start))) last.end = Math.max(last.end, m.end);
    else if (!last || m.start >= last.end) out.push({ ...m });
  }
  return out;
}
