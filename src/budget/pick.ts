// Turns the category a sentence was read as into one of the user's own.
import type { Category } from '../engine/types';

/** Finer than the parser's own categories, for budgets that have them. */
const FINER: [RegExp, string][] = [
  [/\brent\b/i, 'Rent'],
  [/\b(tuition|school|college|course|exam|coaching)\b/i, 'Education'],
  [/\b(flight|hotel|airbnb|oyo|makemytrip|trip|visa|irctc|train)\b/i, 'Travel'],
  [/\b(gift|donation|shagun|rakhi)\b/i, 'Gifts'],
];

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/**
 * `read` is a category id (from an earlier entry with this name) or the name
 * of a built-in category. A category the user named, such as "Coffee", wins
 * over a built-in one, because it is the more particular of the two.
 */
export function pickCategory(read: string | null, words: string, categories: Category[]): string | null {
  const open = categories.filter(c => !c.hidden);
  if (read && open.some(c => c.id === read)) return read;

  const text = plain(words);
  const named = open
    .filter(c => c.name.length > 2 && (text.includes(plain(c.name)) || text.includes(plain(c.name.replace(/s$/i, '')))))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (named) return named.id;

  // One renamed from the built-in name still counts as it.
  const called = (name: string) => open.find(c => (c.key ?? c.name).toLowerCase() === name.toLowerCase()) ?? open.find(c => c.name.toLowerCase() === name.toLowerCase());
  for (const [re, name] of FINER) {
    const finer = re.test(words) && called(name);
    if (finer) return finer.id;
  }
  return (read && called(read)?.id) ?? null;
}
