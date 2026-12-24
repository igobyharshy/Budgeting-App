import { BANKS, CURRENCY } from './vocabulary';

export type TokenKind = 'word' | 'number' | 'clock' | 'date' | 'currency' | 'punct';

/** What a token has been claimed as. Unclaimed words become the item name. */
export type Role = 'when' | 'account' | 'amount' | 'dropped' | 'name';

export type Token = {
  text: string;
  lower: string;
  start: number;
  end: number;
  kind: TokenKind;
  value: number;
  /** Written in words, such as "five fifty six". */
  spelled: boolean;
  role: Role | null;
};

const TOKEN =
  /(?<date>\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2})|\d{1,2}\/\d{1,2})(?![\d/])|(?<clock>\d{1,2}:\d{2})(?!\d)|(?<number>\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?(?![\d])|\d+(?:\.\d+)?)|(?<currency>₹|\/-|rs\.?(?![\p{L}]))|(?<meridiem>[ap]\.\s?m\.?(?![\p{L}]))|(?<word>[\p{L}\p{M}]+(?:['&-][\p{L}\p{M}]+)*)|(?<punct>[^\s\p{L}\p{N}])/giu;

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  ek: 1, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8,
  nau: 9, das: 10, gyarah: 11, barah: 12, pandrah: 15, bees: 20, pachees: 25, pachis: 25,
  tees: 30, chalis: 40, chaalis: 40, pachas: 50, pachaas: 50, saath: 60, sattar: 70,
  pachattar: 75, assi: 80, nabbe: 90,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = {
  hundred: 100, hundreds: 100, sau: 100, thousand: 1000, k: 1000, hazaar: 1000, hazar: 1000, lakh: 100000, lac: 100000,
};
const FRACTIONS: Record<string, number> = { dedh: 1.5, dhai: 2.5, adhai: 2.5 };

const own = (table: Record<string, number>, key: string | undefined) =>
  key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;

function scan(source: string): Token[] {
  // Same length as the source, so offsets still point into what the user typed.
  const text = source
    .replace(/[’‘]/g, "'")
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966));
  const tokens: Token[] = [];
  const push = (raw: string, start: number, kind: TokenKind, value = NaN) =>
    tokens.push({
      text: source.slice(start, start + raw.length),
      lower: raw.toLowerCase(),
      start,
      end: start + raw.length,
      kind,
      value,
      spelled: false,
      role: null,
    });

  for (const m of text.matchAll(TOKEN)) {
    const g = m.groups!;
    if (g.date) push(m[0], m.index, 'date');
    else if (g.clock) push(m[0], m.index, 'clock');
    else if (g.number) push(m[0], m.index, 'number', Number(m[0].replace(/,/g, '')));
    else if (g.currency) push(m[0], m.index, 'currency');
    else if (g.meridiem) {
      push(m[0], m.index, 'word');
      tokens.at(-1)!.lower = m[0][0]!.toLowerCase() + 'm';
    } else if (g.word) {
      const lower = m[0].toLowerCase();
      const parts = m[0].split('-');
      const isNumber = (p: string) => p.toLowerCase() in { ...ONES, ...TENS, ...SCALES };
      if (parts.length > 1 && parts.every(isNumber)) {
        let at = m.index;
        for (const part of parts) {
          push(part, at, 'word');
          at += part.length + 1;
        }
      } else push(m[0], m.index, CURRENCY.has(lower) ? 'currency' : 'word');
    } else push(m[0], m.index, 'punct');
  }
  return tokens;
}

/** "S B I" and "S.B.I." are how dictation spells a bank said letter by letter. */
function joinSpelledBanks(tokens: Token[], source: string): Token[] {
  const acronyms = new Set(BANKS.flatMap(b => b.names).filter(n => /^[a-z]{3,5}$/.test(n)));
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; ) {
    let letters = '';
    let j = i;
    let last = i;
    while (j < tokens.length) {
      const t = tokens[j]!;
      if (t.kind === 'word' && t.lower.length === 1) {
        letters += t.lower;
        last = j;
      } else if (!(t.lower === '.' && letters)) break;
      j++;
      if (acronyms.has(letters)) break;
    }
    if (acronyms.has(letters)) {
      const first = tokens[i]!;
      const end = tokens[last]!.end;
      out.push({ ...first, text: source.slice(first.start, end), lower: letters, end });
      i = last + 1;
    } else out.push(tokens[i++]!);
  }
  return out;
}

/** Reads the number starting at `i`, or returns null. */
function readNumber(tokens: Token[], i: number): { value: number; next: number; spelled: boolean } | null {
  let total = 0;
  let current: number | null = null;
  let afterScale = false;
  let spelled = false;
  let j = i;

  // One figure or a number under 100 in words.
  const small = (at: number): { value: number; next: number; digits: boolean } | null => {
    const t = tokens[at];
    if (!t) return null;
    if (t.kind === 'number') return { value: t.value, next: at + 1, digits: true };
    // "dost ke saath" is "with a friend", not sixty.
    if (t.lower === 'saath' && ['ke', 'mere', 'uske', 'unke'].includes(tokens[at - 1]?.lower ?? '')) return null;
    const tens = own(TENS, t.lower);
    if (tens !== undefined) {
      const ones = own(ONES, tokens[at + 1]?.lower);
      return ones !== undefined && ones > 0 && ones < 10
        ? { value: tens + ones, next: at + 2, digits: false }
        : { value: tens, next: at + 1, digits: false };
    }
    const ones = own(ONES, t.lower);
    return ones === undefined ? null : { value: ones, next: at + 1, digits: false };
  };
  const scaleAt = (at: number) => own(SCALES, tokens[at]?.lower);

  while (j < tokens.length) {
    const word = tokens[j]!.lower;
    const nextScale = scaleAt(j + 1);
    const scale = scaleAt(j);
    const fraction = own(FRACTIONS, word);
    if (current === null && fraction !== undefined && nextScale) {
      current = fraction;
      spelled = true;
      j++;
    } else if (current === null && word === 'saadhe' && small(j + 1) && scaleAt(small(j + 1)!.next)) {
      const n = small(j + 1)!;
      current = n.value + 0.5;
      spelled = true;
      j = n.next;
    } else if (current === null && (word === 'a' || word === 'do') && nextScale && nextScale >= 100) {
      current = word === 'do' ? 2 : 1;
      spelled = true;
      j++;
    } else if (scale !== undefined) {
      if (word === 'k' && (current === null || tokens[j]!.start !== tokens[j - 1]!.end)) break;
      if (current === null) {
        if (total > 0) break;
        current = 1;
      }
      if (scale >= 1000) {
        total += current * scale;
        current = null;
      } else current *= scale;
      afterScale = true;
      spelled ||= word !== 'k';
      j++;
    } else if (word === 'and' && afterScale && tokens[j - 1]?.lower !== 'and' && small(j + 1) && (!small(j + 1)!.digits || (current !== null && small(j + 1)!.value < 100))) {
      j++;
    } else {
      const n = small(j);
      if (!n) {
        const ones = own(ONES, tokens[j + 1]?.lower);
        // "five oh six"
        if ((word === 'oh' || word === 'o') && current !== null && !afterScale && ones !== undefined && ones < 10) {
          current = current * 100 + ones;
          j += 2;
        }
        break;
      }
      if (current === null && (total === 0 || n.value < 1000)) {
        // "two thousand 500" is one number; "2000 500" never gets here.
        current = n.value;
        spelled ||= !n.digits;
        if (n.digits && afterScale && n.value < 100) {
          current = null;
          break;
        }
        j = n.next;
      } else if (current !== null && afterScale && current % 100 === 0 && n.value > 0 && n.value < 100 && (!n.digits || tokens[j - 1]?.lower === 'and')) {
        current += n.value;
        j = n.next;
      } else if (current !== null && !afterScale && spelled && !n.digits && current > 0 && current < 100 && n.value >= 10) {
        // "five fifty six" and "one twenty" are how prices are said aloud.
        current = current * 100 + n.value;
        j = n.next;
        break;
      } else break;
    }
  }
  if (j === i || (current === null && total === 0)) return null;
  return { value: Math.round((total + (current ?? 0)) * 100) / 100, next: j, spelled };
}

export function tokenize(source: string): Token[] {
  const tokens = joinSpelledBanks(scan(source), source);
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; ) {
    const n = readNumber(tokens, i);
    if (n) {
      const first = tokens[i]!;
      const end = tokens[n.next - 1]!.end;
      const text = source.slice(first.start, end);
      out.push({ ...first, text, lower: text.toLowerCase(), end, kind: 'number', value: n.value, spelled: n.spelled });
      i = n.next;
    } else out.push(tokens[i++]!);
  }
  return out;
}
