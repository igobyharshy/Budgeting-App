import type { Token } from './tokenize';
import { UNITS } from './vocabulary';

type Clock = { hour: number; minute: number; meridiem: 'am' | 'pm' | null };
type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

/** One phrase about when, and the token it starts at. */
export type WhenMention = {
  at: number;
  date?: Date;
  /** A guess for a loose phrase such as "last week". */
  guess?: boolean;
  /** An exact moment, such as "two hours ago". */
  moment?: Date;
  clock?: Clock;
  part?: PartOfDay;
};

export type When = { date: string; time: string; dateIsGuess: boolean };

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAME =
  /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/;
const PARTS: Record<string, PartOfDay> = {
  morning: 'morning', subah: 'morning',
  afternoon: 'afternoon', dopahar: 'afternoon', dopeher: 'afternoon',
  evening: 'evening', shaam: 'evening', sham: 'evening',
  tonight: 'night', night: 'night', raat: 'night',
};
const PART_HOUR: Record<PartOfDay, number> = { morning: 9, afternoon: 14, evening: 18, night: 21 };
const ORDINAL_SUFFIX = new Set(['st', 'nd', 'rd', 'th', 'tarikh']);
const BEFORE_WHEN = new Set(['on', 'the', 'at', 'around', 'this', 'in', 'last', 'by', 'of']);

const pad = (n: number) => String(n).padStart(2, '0');
export const toDateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toTimeString = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Finds date and time phrases and claims their tokens. */
export function findWhen(tokens: Token[], now: Date): WhenMention[] {
  const found: WhenMention[] = [];
  const word = (i: number) => (tokens[i] && tokens[i]!.role === null ? tokens[i]!.lower : '');
  const number = (i: number) => (tokens[i]?.kind === 'number' && tokens[i]!.role === null ? tokens[i]!.value : NaN);

  const claim = (from: number, to: number, mention: Omit<WhenMention, 'at'>) => {
    let start = from;
    while (start > 0 && BEFORE_WHEN.has(word(start - 1))) start--;
    for (let k = start; k < to; k++) tokens[k]!.role = 'when';
    found.push({ at: from, ...mention });
  };
  const daysAgo = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);
  /** A calendar day. With no year it is the most recent one, because logs are about the past. */
  const calendarDay = (day: number, month: number, year?: number): Date | null => {
    const y = year === undefined ? now.getFullYear() : year < 100 ? 2000 + year : year;
    const make = (yy: number) => {
      const d = new Date(yy, month, day);
      return d.getMonth() === month && d.getDate() === day ? d : null;
    };
    const d = make(y);
    return year === undefined && (!d || d > now) ? make(y - 1) : d;
  };

  /** "8 in the morning", "9 at night": the index after the part of day, or 0. */
  const partAfter = (i: number) => {
    const at = word(i) === 'in' && word(i + 1) === 'the' ? i + 2 : word(i) === 'at' ? i + 1 : 0;
    return at && Object.hasOwn(PARTS, word(at)) ? at + 1 : 0;
  };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.role !== null) continue;
    const w = t.lower;
    const n = number(i);

    if (w === 'day' && word(i + 1) === 'before' && word(i + 2) === 'yesterday') claim(i, i + 3, { date: daysAgo(2) });
    else if (w === 'parso' || w === 'parson') claim(i, i + 1, { date: daysAgo(2) });
    else if (w === 'last' && word(i + 1) === 'night') claim(i, i + 2, { date: daysAgo(1), part: 'night' });
    else if (w === 'yesterday' || w === 'kal') claim(i, i + 1, { date: daysAgo(1) });
    else if (w === 'today' || w === 'aaj') claim(i, i + 1, { date: daysAgo(0) });
    else if ((w === 'just' || w === 'right') && word(i + 1) === 'now') claim(i, i + 2, { moment: now });
    else if (w === 'abhi') claim(i, i + 1, { moment: now });
    else if (w === 'last' && word(i + 1) === 'week') claim(i, i + 2, { date: daysAgo(7), guess: true });
    else if (w === 'last' && word(i + 1) === 'month') {
      const lastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
      claim(i, i + 2, {
        date: new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), lastDay)),
        guess: true,
      });
    } else if (WEEKDAYS.includes(w)) claim(i, i + 1, { date: daysAgo((now.getDay() - WEEKDAYS.indexOf(w) + 7) % 7 || 7) });
    else if (t.kind === 'date') {
      const p = t.lower.split(/[/-]/).map(Number);
      const isIso = t.lower.length > 7 && p[0]! > 31;
      const d = isIso ? calendarDay(p[2]!, p[1]! - 1, p[0]) : calendarDay(p[0]!, p[1]! - 1, p[2]);
      if (d && !UNITS.has(word(i + 1))) claim(i, i + 1, { date: d });
      else t.role = 'dropped';
    } else if (t.kind === 'clock') {
      const [hour, minute] = t.lower.split(':').map(Number) as [number, number];
      const mer = word(i + 1);
      const said = mer === 'am' || mer === 'pm' ? mer : null;
      if (hour < 24 && minute < 60) claim(i, i + (said ? 2 : 1), { clock: { hour, minute, meridiem: said } });
      else t.role = 'dropped';
    } else if (!Number.isNaN(n)) {
      const next = word(i + 1);
      const ago = (at: number) => ['ago', 'back', 'pehle'].includes(word(at));
      const isHalfHour = ['half'].includes(word(i - 1));
      if (Number.isInteger(n) && /^(days?|din)$/.test(next) && ago(i + 2)) claim(i, i + 3, { date: daysAgo(n) });
      else if (Number.isInteger(n) && /^weeks?$/.test(next) && ago(i + 2)) claim(i, i + 3, { date: daysAgo(7 * n), guess: true });
      else if (/^(hours?|hrs?|ghante)$/.test(next) && ago(i + 2) && !isHalfHour)
        claim(i, i + 3, { moment: new Date(now.getTime() - n * 3_600_000) });
      else if (/^(minutes?|mins?)$/.test(next) && ago(i + 2)) claim(i, i + 3, { moment: new Date(now.getTime() - n * 60_000) });
      else if ((next === 'am' || next === 'pm') && n >= 1 && n <= 12 && Number.isInteger(n))
        claim(i, i + 2, { clock: { hour: n, minute: 0, meridiem: next } });
      else if (/^(baje|o'clock|oclock)$/.test(next) && n >= 1 && n <= 12)
        claim(i, i + 2, { clock: { hour: Math.floor(n), minute: Math.round((n % 1) * 60), meridiem: null } });
      else if (n >= 1 && n <= 12 && Number.isInteger(n) && partAfter(i + 1))
        claim(i, partAfter(i + 1), { clock: { hour: n, minute: 0, meridiem: null }, part: PARTS[word(partAfter(i + 1) - 1)] });
      else if (Number.isInteger(n) && n >= 1 && n <= 31) {
        let j = i + 1;
        const ordinal = ORDINAL_SUFFIX.has(word(j)) && (word(j) === 'tarikh' || tokens[j]!.start === t.end);
        if (ordinal) j++;
        if (word(j) === 'of') j++;
        if (MONTH_NAME.test(word(j))) {
          const year = number(j + 1) >= 2000 && number(j + 1) < 2100 ? number(j + 1) : undefined;
          const d = calendarDay(n, MONTHS.indexOf(word(j).slice(0, 3)), year);
          if (d) claim(i, j + (year ? 2 : 1), { date: d });
        } else if (ordinal) {
          // "on the 20th": the last time that day came round.
          const thisMonth = n <= now.getDate();
          const d = new Date(now.getFullYear(), now.getMonth() - (thisMonth ? 0 : 1), n);
          if (d.getDate() === n) claim(i, i + 2, { date: d });
        }
      }
    } else if (MONTH_NAME.test(w) && Number.isInteger(number(i + 1)) && number(i + 1) <= 31) {
      let j = i + 2;
      if (ORDINAL_SUFFIX.has(word(j)) && tokens[j]!.start === tokens[j - 1]!.end) j++;
      const d = calendarDay(number(i + 1), MONTHS.indexOf(w.slice(0, 3)));
      if (d) claim(i, j, { date: d });
    } else if ((w === 'an' || w === 'a') && word(i + 1) === 'hour' && word(i + 2) === 'ago')
      claim(i, i + 3, { moment: new Date(now.getTime() - 3_600_000) });
    else if (w === 'half' && /^(an|a)$/.test(word(i + 1)) && word(i + 2) === 'hour' && word(i + 3) === 'ago')
      claim(i, i + 4, { moment: new Date(now.getTime() - 1_800_000) });
    else if (w === 'noon') claim(i, i + 1, { clock: { hour: 12, minute: 0, meridiem: 'pm' } });
    else if (w === 'midnight') claim(i, i + 1, { clock: { hour: 12, minute: 0, meridiem: 'am' } });
    else if (Object.hasOwn(PARTS, w)) claim(i, i + 1, { part: PARTS[w] });
  }
  return found;
}

function hourOf(clock: Clock, part: PartOfDay | undefined, isToday: boolean, now: Date): number {
  const h = clock.hour;
  if (clock.meridiem) return (h % 12) + (clock.meridiem === 'pm' ? 12 : 0);
  if (h === 0 || h > 12) return h;
  if (part) return part === 'morning' ? h % 12 : part === 'night' && (h === 12 || h < 5) ? h % 12 : (h % 12) + 12;
  // No am or pm. Today, take the latest reading that has already happened.
  const morning = h % 12;
  const evening = morning + 12;
  const isPast = (hour: number) => hour * 60 + clock.minute <= now.getHours() * 60 + now.getMinutes();
  if (isToday) return isPast(evening) ? evening : morning;
  return h < 8 || h === 12 ? evening : morning;
}

/** Turns the phrases that apply to one entry into a date and a time. Anything unsaid is now. */
export function resolveWhen(mentions: WhenMention[], now: Date): When {
  const moment = mentions.find(m => m.moment)?.moment;
  if (moment) return { date: toDateString(moment), time: toTimeString(moment), dateIsGuess: false };

  const dated = mentions.find(m => m.date);
  const clock = mentions.find(m => m.clock)?.clock;
  const part = mentions.find(m => m.part)?.part;
  const result = new Date(dated?.date ?? now);
  const isToday = toDateString(result) === toDateString(now);
  result.setHours(now.getHours(), now.getMinutes(), 0, 0);

  if (clock) result.setHours(hourOf(clock, part, isToday, now), clock.minute);
  else if (part) {
    result.setHours(PART_HOUR[part], 0);
    if (isToday && result > now) result.setHours(now.getHours(), now.getMinutes());
  }
  // "Dinner at 9 pm", said the next morning, was yesterday.
  if (clock && !dated && result > now) result.setDate(result.getDate() - 1);
  return { date: toDateString(result), time: toTimeString(result), dateIsGuess: dated?.guess ?? false };
}

/** The mentions for one entry: its own first, then ones shared by the whole sentence. */
export function mentionsFor(all: WhenMention[], from: number, to: number): WhenMention[] {
  const inside = (m: WhenMention) => m.at >= from && m.at < to;
  const pick = (has: (m: WhenMention) => unknown) => {
    const some = all.filter(has);
    const mine = some.filter(inside);
    if (mine.length) return mine;
    return some.length === 1 ? some : some.filter(m => m.at < from).slice(-1);
  };
  // "Uber 220 yesterday 6 pm and today 240": the 6 pm belongs to yesterday alone.
  const hasOwnDate = all.some(m => inside(m) && (m.date || m.moment));
  const time = (has: (m: WhenMention) => unknown) => (hasOwnDate ? all.filter(m => has(m) && inside(m)) : pick(has));
  return [...new Set([...pick(m => m.date || m.moment), ...time(m => m.clock), ...time(m => m.part)])];
}
