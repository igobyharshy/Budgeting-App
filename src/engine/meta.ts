// Actual has no field for time of day or for what kind of account an account
// is. Both are kept in fields it already stores, syncs and exports, so a
// backup still opens in Actual and nothing here needs a change to its database.

import { BANKS } from '../parser/vocabulary';
import type { AccountType } from '../parser/types';

const TIME_ID = /^quicklog:([01]\d|2[0-3]):([0-5]\d):/;

/** Stored in `imported_id`, which Actual otherwise fills only for bank imports. */
export const timeToId = (time: string | null) => `quicklog:${time ?? 'none'}:${crypto.randomUUID()}`;

export function idToTime(importedId: string | null | undefined): string | null {
  const m = importedId?.match(TIME_ID);
  return m ? `${m[1]}:${m[2]}` : null;
}

export type AccountMeta = { type: AccountType; bank?: string; aliases: string[] };

const META_LINE = /^quicklog (\{.*\})$/m;

export function guessMeta(name: string): AccountMeta {
  const lower = name.toLowerCase();
  const type: AccountType = /credit|card/.test(lower) && !/debit/.test(lower)
    ? 'credit'
    : /\bcash\b/.test(lower)
      ? 'cash'
      : /wallet/.test(lower)
        ? 'wallet'
        : 'bank';
  const bank = BANKS.find(b => b.names.some(n => new RegExp(`\\b${n}\\b`).test(lower)))?.bank;
  return { type, bank, aliases: [] };
}

/** Reads our line from the account's note. The user's own note text is left alone. */
export function readMeta(note: string | null | undefined, name: string): AccountMeta {
  const guess = guessMeta(name);
  const json = note?.match(META_LINE)?.[1];
  if (!json) return guess;
  try {
    const saved = JSON.parse(json) as Partial<AccountMeta>;
    return {
      type: saved.type ?? guess.type,
      bank: saved.bank ?? guess.bank,
      aliases: Array.isArray(saved.aliases) ? saved.aliases.filter(a => typeof a === 'string') : [],
    };
  } catch {
    return guess;
  }
}

export function writeMeta(note: string | null | undefined, meta: AccountMeta): string {
  const line = `quicklog ${JSON.stringify(meta)}`;
  const rest = (note ?? '').replace(META_LINE, '').trim();
  return rest ? `${rest}\n${line}` : line;
}
