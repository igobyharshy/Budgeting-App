// Actual has no field for time of day, for what kind of account an account
// is, or for a category's icon. They are kept in fields it already stores,
// syncs and exports, so a backup still opens in Actual and nothing here needs
// a change to its database.

import { BANKS } from '../parser/vocabulary';
import type { AccountType } from '../parser/types';

const TIME_ID = /^quicklog:([01]\d|2[0-3]):([0-5]\d):/;

/** Stored in `imported_id`, which Actual otherwise fills only for bank imports. */
export const timeToId = (time: string | null) => `quicklog:${time ?? 'none'}:${crypto.randomUUID()}`;

export function idToTime(importedId: string | null | undefined): string | null {
  const m = importedId?.match(TIME_ID);
  return m ? `${m[1]}:${m[2]}` : null;
}

const META_LINE = /^quicklog (\{.*\})$/m;

/** Reads our line from a note. The user's own note text is left alone. */
export function readLine(note: string | null | undefined): Record<string, unknown> | null {
  const json = note?.match(META_LINE)?.[1];
  if (!json) return null;
  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function writeLine(note: string | null | undefined, data: object): string {
  const line = `quicklog ${JSON.stringify(data)}`;
  const rest = plainNote(note);
  return rest ? `${rest}\n${line}` : line;
}

/** The note as the user wrote it. */
export const plainNote = (note: string | null | undefined) => (note ?? '').replace(META_LINE, '').trim();

export type AccountMeta = { type: AccountType; bank?: string; aliases: string[] };

const TYPES: AccountType[] = ['bank', 'credit', 'cash', 'wallet', 'investment', 'loan'];

export function guessMeta(name: string): AccountMeta {
  const lower = name.toLowerCase();
  const type: AccountType = /\bloan\b|mortgage/.test(lower) ? 'loan'
    : /mutual fund|\bppf\b|\bepf\b|\bnps\b|stocks|zerodha|groww|fixed deposit|\bfd\b|invest|gold/.test(lower) ? 'investment'
    : /credit|card/.test(lower) && !/debit/.test(lower) ? 'credit'
    : /\bcash\b/.test(lower) ? 'cash'
    : /wallet/.test(lower) ? 'wallet'
    : 'bank';
  const bank = BANKS.find(b => b.names.some(n => new RegExp(`\\b${n}\\b`).test(lower)))?.bank;
  return { type, bank, aliases: [] };
}

export function readMeta(note: string | null | undefined, name: string): AccountMeta {
  const guess = guessMeta(name);
  const saved = readLine(note);
  if (!saved) return guess;
  return {
    type: TYPES.find(t => t === saved.type) ?? guess.type,
    bank: typeof saved.bank === 'string' ? saved.bank : guess.bank,
    aliases: Array.isArray(saved.aliases) ? saved.aliases.filter(a => typeof a === 'string') : [],
  };
}

export const writeMeta = (note: string | null | undefined, meta: AccountMeta) => writeLine(note, meta);
