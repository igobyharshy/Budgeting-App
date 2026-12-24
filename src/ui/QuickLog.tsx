import { useEffect, useMemo, useRef, useState } from 'react';

import type { Account, LogDraft } from '../engine';
import { parseLog } from '../parser/parse';
import type { AccountReading, Entry, Habit, NewAccount } from '../parser/types';
import { fieldsFromEntry, otherParty, problemsIn, toDraft } from './draft';
import type { Fields } from './draft';
import { AccountChips, EntryFields, WhenChips } from './EntryFields';
import { dayLabel, inr, textToPaise } from './format';
import { SentenceField } from './SentenceField';
import type { SentenceHandle } from './SentenceField';

/** A phrase that was unclear until the user picked an account for it. */
export type Learned = { phrase: string; accountId: string };

type Props = {
  text: string;
  onText: (text: string) => void;
  accounts: Account[];
  categories: string[];
  habits: ReadonlyMap<string, Habit>;
  onSave: (drafts: LogDraft[], learned: Learned[]) => Promise<boolean>;
  onCreateAccount: (account: NewAccount) => Promise<string | null>;
  onOpenAccounts: () => void;
};

function noteFor(entry: Entry, isAccountTouched: boolean): string | null {
  const other = otherParty(entry);
  const notes = [
    other && `${entry.type === 'expense' ? 'Paid to' : 'From'} ${other}.`,
    entry.math && `Worked out from ${entry.math}.`,
    entry.approx && 'You said “about”, so check the amount.',
    entry.dateIsGuess && `No exact day given, so this is set to ${dayLabel(entry.date)}.`,
    entry.account.fromHabit && !isAccountTouched && 'Same account as last time.',
  ].filter(Boolean);
  return notes.join(' ') || null;
}

export function QuickLog({ text, onText, accounts, categories, habits, onSave, onCreateAccount, onOpenAccounts }: Props) {
  // Unsaid times mean "now", which is when the user started this sentence.
  const [now, setNow] = useState(() => new Date());
  const [changes, setChanges] = useState<Partial<Fields>[]>([]);
  const [hasAnswered, setHasAnswered] = useState(false);
  const field = useRef<SentenceHandle>(null);
  const card = useRef<HTMLFormElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);

  const { entries, marks, negated } = useMemo(
    () => parseLog(text, { now, accounts, habits }),
    [text, now, accounts, habits],
  );
  const fields = entries.map((e, i): Fields => ({ ...fieldsFromEntry(e), ...changes[i] }));
  const problems = fields.map(problemsIn);

  const setText = (next: string) => {
    if (!text.trim()) setNow(new Date());
    // A correction stays with its entry until the number of entries changes.
    const count = parseLog(next, { now, accounts, habits }).entries.length;
    if (!next.trim() || count !== entries.length) setChanges([]);
    onText(next);
  };
  const change = (index: number | 'all', patch: Partial<Fields>) =>
    setChanges(old => entries.map((_, i) => (index === 'all' || i === index ? { ...old[i], ...patch } : (old[i] ?? {}))));

  // One question at a time, in the order the card shows them.
  const unclear = problems.findIndex(p => p.length > 0);
  const problem = unclear === -1 ? null : problems[unclear]![0]!;
  const asksForAccount = problem === 'account' || problem === 'toAccount';
  const accountKey = problem === 'toAccount' ? 'toAccountId' : 'accountId';
  const reading: AccountReading | null | undefined =
    asksForAccount ? (problem === 'toAccount' ? entries[unclear]!.toAccount : entries[unclear]!.account) : null;

  const answer = (accountId: string) => {
    setHasAnswered(true);
    setChanges(old =>
      entries.map((e, i) => {
        const same = (accountKey === 'toAccountId' ? e.toAccount : e.account)?.phrase === reading?.phrase;
        return same && !fields[i]![accountKey] ? { ...old[i], [accountKey]: accountId } : (old[i] ?? {});
      }),
    );
  };
  // The button that was pressed is gone, so focus moves on to Save.
  useEffect(() => {
    if (!hasAnswered || asksForAccount) return;
    setHasAnswered(false);
    saveButton.current?.focus();
  }, [hasAnswered, asksForAccount]);
  const create = async (account: NewAccount) => {
    const id = await onCreateAccount(account);
    if (id) answer(id);
  };

  const showProblem = () => {
    if (!problem) return;
    const target = asksForAccount
      ? card.current?.querySelector<HTMLElement>('.question button')
      : card.current?.querySelectorAll('.entry')[unclear]?.querySelector<HTMLElement>(`[data-field="${problem}"]`);
    target?.focus();
  };

  const save = async () => {
    if (!entries.length) return;
    if (problem) return showProblem();
    const learned = entries.flatMap((e, i): Learned[] => {
      const chosen = fields[i]!.accountId!;
      return e.account.phrase && e.account.options.includes(chosen) ? [{ phrase: e.account.phrase, accountId: chosen }] : [];
    });
    // Emptied at once, so the next sentence can start and a second press saves nothing.
    setChanges([]);
    onText('');
    field.current?.focus();
    if (await onSave(fields.map(toDraft), learned)) return;
    // Not saved: give the sentence back, unless a new one has been started.
    if (field.current?.isEmpty()) {
      setChanges(changes);
      onText(text);
    }
  };

  const many = fields.length > 1;
  const same = <K extends keyof Fields>(key: K) => fields.every(f => f[key] === fields[0]![key]);
  const sharesAccount = many && same('accountId') && same('toAccountId') && same('type');
  const sharesWhen = many && same('date') && same('time');
  const total = fields.reduce((sum, f) => sum + (textToPaise(f.amountText) ?? 0), 0);
  const named = (name: string) => (many ? `${name}, all entries` : name);

  return (
    <section className="quick-log" aria-label="Log an expense">
      <SentenceField ref={field} value={text} marks={marks} onChange={setText} onEnter={save} />

      {negated && <p className="hint">Sounds like you didn’t buy it, so there’s nothing to log.</p>}

      {fields.length > 0 && (
        <form
          ref={card}
          className="reading"
          aria-label="Check before saving"
          onSubmit={e => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="entries">
            {fields.map((f, i) => (
              <EntryFields
                key={i}
                fields={f}
                onChange={patch => change(i, patch)}
                accounts={accounts}
                categories={categories}
                label={many ? f.item || `entry ${i + 1}` : ''}
                note={noteFor(entries[i]!, changes[i]?.accountId !== undefined)}
                parts={{ account: !sharesAccount, when: !sharesWhen, type: !many }}
              />
            ))}
          </div>
          {(sharesAccount || sharesWhen) && (
            <div className="chips shared">
              {sharesAccount && <AccountChips fields={fields[0]!} onChange={p => change('all', p)} accounts={accounts} named={named} />}
              {sharesWhen && <WhenChips fields={fields[0]!} onChange={p => change('all', p)} named={named} />}
            </div>
          )}

          {asksForAccount && (
            <fieldset className="question">
              <legend>{questionFor(problem, reading, fields[unclear]!)}</legend>
              {accounts
                .filter(a => (reading?.options.length ? reading.options.includes(a.id) : !reading?.create.length))
                .filter(a => problem !== 'toAccount' || a.id !== fields[unclear]!.accountId)
                .map(a => <button key={a.id} type="button" className="button tonal" onClick={() => answer(a.id)}>{a.name}</button>)}
              {reading?.create.map(c => (
                <button key={c.name} type="button" className="button tonal" onClick={() => void create(c)}>Add {c.name}</button>
              ))}
              {!reading?.options.length && (
                <button type="button" className="button text" onClick={onOpenAccounts}>
                  {reading?.create.length ? 'Use another account' : 'Add an account'}
                </button>
              )}
            </fieldset>
          )}

          {/* The question above already has the buttons that move things along. */}
          <button ref={saveButton} type="submit" hidden={asksForAccount} className="button filled save" aria-disabled={problem !== null}>
            {problem === 'amount' ? 'Add the amount'
              : problem === 'item' ? 'Say what it was'
              : many ? `Save ${fields.length} for ${inr(total)}`
              : `Save ${inr(total)}`}
          </button>
        </form>
      )}
    </section>
  );
}

function questionFor(problem: string | null, reading: AccountReading | null | undefined, f: Fields): string {
  if (reading?.create.length) return `You haven’t added ${reading.create[0]!.bank || 'a cash account'} yet. Which is it?`;
  if (reading?.options.length) return `Which account is “${reading.phrase}”?`;
  if (problem === 'toAccount') return 'Where did it go?';
  return f.type === 'income' ? 'Where did it arrive?' : 'How did you pay?';
}
