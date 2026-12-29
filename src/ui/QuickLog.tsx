import { useEffect, useMemo, useRef, useState } from 'react';

import { billFor } from '../budget/match';
import { pickCategory } from '../budget/pick';
import { allCategories } from '../budget/plan';
import * as engine from '../engine';
import type { Bill, BudgetMonth, NewAccountInput } from '../engine';
import { parseLog } from '../parser/parse';
import { entryFromMessage, readBankMessage } from '../parser/sms';
import type { AccountReading, Entry, EntryType, NewAccount, ParsedLog } from '../parser/types';
import { useIsPC } from './device';
import { fieldsFromEntry, otherParty, problemsIn, takesCategory, toDraft } from './draft';
import type { Fields } from './draft';
import { AccountChips, EntryFields, WhenChips } from './EntryFields';
import { dayLabel, dueLabel, inr, textToPaise } from './format';
import { SentenceField } from './SentenceField';
import type { SentenceHandle } from './SentenceField';
import { useMonth, useStore } from './store';

/** Money that comes in is worth saying on the button. */
const KIND: Record<EntryType, string> = { expense: '', income: ' as received', refund: ' as a refund', transfer: ' as moved' };

type Reading = ParsedLog & { isMessage: boolean };

type Props = {
  text: string;
  onText: (text: string) => void;
  /** After saving, with the new entries' ids. */
  onSaved: (ids: string[]) => void;
  onAddAccount: () => void;
  autoFocus?: boolean;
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

/** What the category will have left, which is the question behind most purchases. */
function leftAfter(fields: Fields[], index: number, month: BudgetMonth | null, isCounted: (f: Fields) => boolean): { name: string; left: number } | null {
  const f = fields[index]!;
  if (!month || !f.category || f.type === 'refund' || !isCounted(f) || !f.date.startsWith(month.month)) return null;
  const category = allCategories(month).find(c => c.id === f.category);
  // Without a budget there is nothing to be left of.
  if (!category || (category.budgeted === 0 && category.balance <= 0)) return null;
  const spent = fields
    .slice(0, index + 1)
    .filter(o => o.category === f.category && isCounted(o) && o.type !== 'refund' && o.date.startsWith(month.month))
    .reduce((sum, o) => sum + (textToPaise(o.amountText) ?? 0), 0);
  return { name: category.name, left: category.balance - spent };
}

export function QuickLog({ text, onText, onSaved, onAddAccount, autoFocus }: Props) {
  const { accounts: everyAccount, bills, categories, habits, today, run, notify } = useStore();
  const accounts = useMemo(() => everyAccount.filter(a => !a.closed), [everyAccount]);
  const month = useMonth(today.slice(0, 7));
  // Unsaid times mean "now", which is when the user started this sentence.
  const [now, setNow] = useState(() => new Date());
  const [changes, setChanges] = useState<Partial<Fields>[]>([]);
  const [hasAnswered, setHasAnswered] = useState(false);
  const field = useRef<SentenceHandle>(null);
  const card = useRef<HTMLFormElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);

  const read = (value: string, at = now): Reading => {
    const message = readBankMessage(value, at);
    return message
      ? { entries: [entryFromMessage(message, accounts, at)], marks: [], negated: false, isMessage: true }
      : { ...parseLog(value, { now: at, accounts, habits }), isMessage: false };
  };
  const { entries, marks, negated, isMessage } = useMemo(() => read(text), [text, now, accounts, habits]);
  // Each bill is paid once, by the first entry that names it. The user can say it is something else.
  const paid: (Bill | null)[] = [];
  const fields = entries.map((e, i): Fields => {
    const read = { ...fieldsFromEntry(e, pickCategory(e.category, `${e.item} ${e.payee ?? ''}`, categories)), ...changes[i] };
    const bill = changes[i]?.billId === null ? null : billFor(read, bills.filter(b => !paid.includes(b)));
    paid.push(bill);
    // The bill already says where it belongs, unless the user just said otherwise.
    return bill?.category && changes[i]?.category === undefined ? { ...read, category: bill.category } : read;
  });
  const problems = fields.map(problemsIn);

  const setText = (next: string) => {
    if (!text.trim()) setNow(new Date());
    // A correction stays with its entry until the number of entries changes.
    const count = read(next).entries.length;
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
    const made = await run(() => engine.addAccount(account satisfies NewAccountInput));
    if (made) answer(made.value);
  };

  const showProblem = () => {
    if (!problem) return;
    const target = asksForAccount
      ? card.current?.querySelector<HTMLElement>('.question button')
      : card.current?.querySelectorAll('.entry')[unclear]?.querySelector<HTMLElement>(`[data-field="${problem}"]`);
    target?.focus();
  };

  /** The user picked an account for an unclear phrase, so next time it is known. */
  const learn = async (): Promise<string> => {
    const learned = new Map(
      entries.flatMap((e, i) => {
        const chosen = fields[i]!.accountId!;
        return e.account.phrase && (isMessage || e.account.options.includes(chosen)) ? [[e.account.phrase, chosen] as const] : [];
      }),
    );
    for (const [phrase, accountId] of learned) {
      for (const account of await engine.listAccounts()) {
        const others = account.aliases.filter(a => a !== phrase);
        if (account.id === accountId) await engine.setAliases(account, [...others, phrase]);
        else if (others.length !== account.aliases.length) await engine.setAliases(account, others);
      }
    }
    const all = learned.size ? await engine.listAccounts() : [];
    return [...learned].map(([phrase, id]) => ` “${phrase}” now means ${all.find(a => a.id === id)?.name}.`).join('');
  };

  const save = async () => {
    if (!entries.length) return;
    if (problem) return showProblem();
    const drafts = fields.map((f, i) => ({ ...toDraft(f, accounts), billId: paid[i]?.id ?? null }));
    const settled = paid.filter(b => b !== null);
    const last = leftAfter(fields, fields.length - 1, month, f => takesCategory(f, accounts));
    // Emptied at once, so the next sentence can start and a second press saves nothing.
    setChanges([]);
    onText('');
    field.current?.focus();
    const done = await run(async () => {
      const ids = await engine.saveLogs(drafts);
      for (const bill of settled) await engine.skipBill(bill);
      return { ids, lesson: await learn() };
    });
    if (done) {
      const { ids, lesson } = done.value;
      const sum = drafts.reduce((total, d) => total + d.amount, 0);
      const left = last && fields.length === 1 ? (last.left >= 0 ? ` ${inr(last.left)} left in ${last.name}.` : ` ${last.name} is ${inr(-last.left)} over.`) : '';
      notify({
        text: `Logged ${drafts.length > 1 ? `${drafts.length} entries, ` : ''}${inr(sum)}.${settled.length ? ` ${settled.map(b => b.name).join(' and ')} ${settled.length > 1 ? 'are' : 'is'} ${settled[0]!.isIncome ? 'in' : 'paid'}.` : ''}${left}${lesson}`,
        undo: () => run(async () => {
          await engine.removeLogs(ids);
          for (const bill of settled) await engine.unskipBill(bill);
        }),
      });
      return onSaved(ids);
    }
    // Not saved: give the sentence back, unless a new one has been started.
    if (field.current?.isEmpty()) {
      setChanges(changes);
      onText(text);
    }
  };

  const many = fields.length > 1;
  const same = <K extends keyof Fields>(key: K) => fields.every(f => f[key] === fields[0]![key]);
  // A computer has room to show them on every line.
  const isPC = useIsPC();
  const sharesAccount = !isPC && many && same('accountId') && same('toAccountId') && same('type');
  const sharesWhen = !isPC && many && same('date') && same('time');
  const total = fields.reduce((sum, f) => sum + (textToPaise(f.amountText) ?? 0), 0);
  const named = (name: string) => (many ? `${name}, all entries` : name);

  return (
    <section className="quick-log" aria-label="Log an expense">
      <SentenceField ref={field} value={text} marks={marks} onChange={setText} onEnter={() => void save()} autoFocus={autoFocus} />

      {negated && <p className="hint">Sounds like you didn’t buy it, so there’s nothing to log.</p>}

      {fields.length > 0 && (
        <form
          ref={card}
          className="reading"
          aria-label="Check before logging"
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
                label={many ? f.item || `entry ${i + 1}` : ''}
                note={<Notes text={noteFor(entries[i]!, changes[i]?.accountId !== undefined)} after={textToPaise(f.amountText) === null ? null : leftAfter(fields, i, month, x => takesCategory(x, accounts))} bill={paid[i] ?? null} onNotBill={() => change(i, { billId: null })} />}
                parts={{ account: !sharesAccount, when: !sharesWhen, type: isPC || !many }}
              />
            ))}
          </div>
          {(sharesAccount || sharesWhen) && (
            <div className="chips shared">
              {sharesAccount && <AccountChips fields={fields[0]!} onChange={p => change('all', p)} named={named} />}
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
                <button type="button" className="button text" onClick={onAddAccount}>
                  {reading?.create.length ? 'Use another account' : 'Add an account'}
                </button>
              )}
            </fieldset>
          )}

          {/* The question above already has the buttons that move things along. */}
          <div className="save-bar" hidden={asksForAccount}><button ref={saveButton} type="submit" className="button filled save" aria-disabled={problem !== null}>
            {problem === 'amount' ? 'Add the amount'
              : problem === 'item' ? 'Say what it was'
              : many ? `Log ${fields.length} for ${inr(total)}`
              : `Log ${inr(total)}${KIND[fields[0]!.type]}`}{isPC && problem === null && <kbd>Enter</kbd>}
          </button></div>
        </form>
      )}
    </section>
  );
}

function Notes({ text, after, bill, onNotBill }: { text: string | null; after: { name: string; left: number } | null; bill: Bill | null; onNotBill: () => void }) {
  const { today } = useStore();
  return (
    <>
      {text}{text && ' '}
      {bill && <>{bill.isIncome ? 'This is' : 'This pays'} {bill.name}, {dueLabel(bill.nextDate, today).replace(/^D/, 'd')}. <button type="button" className="inline-link" onClick={onNotBill}>It’s something else</button> </>}
      {after && (
        <span className={after.left < 0 ? 'left-after over' : 'left-after'}>
          {after.left < 0 ? `This puts ${after.name} ${inr(-after.left)} over.` : `Leaves ${inr(after.left)} in ${after.name}.`}
        </span>
      )}
    </>
  );
}

function questionFor(problem: string | null, reading: AccountReading | null | undefined, f: Fields): string {
  if (reading?.create.length) return `You haven’t added ${reading.create[0]!.bank || 'a cash account'} yet. Which is it?`;
  if (reading?.options.length) return `Which account is “${reading.phrase}”?`;
  if (problem === 'toAccount') return 'Where did it go?';
  return f.type === 'income' ? 'Where did it arrive?' : 'How did you pay?';
}
