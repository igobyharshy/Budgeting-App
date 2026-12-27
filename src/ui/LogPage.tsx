import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { APP_NAME } from '../app.config';
import { inMonth, spending, visibleCategories } from '../budget/plan';
import type { Bill, Log } from '../engine';
import { PaySheet } from './BillSheets';
import { EditSheet } from './EditSheet';
import { daysUntil, dueLabel, inr, monthLabel } from './format';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Ledger } from './Ledger';
import { Empty, SettingsButton } from './parts';
import { QuickLog } from './QuickLog';
import { go, href } from './router';
import { useMonth, useStore } from './store';
import { UpdateCard } from './Updates';

const EXAMPLES = ['Auto 80 cash', 'Lunch 240 with my SBI card', '2 coffees 180 each, HDFC credit card', 'Kal petrol 500 cash'];
const SHOWN_NEEDS = 3;

type Need = { id: string; icon: IconName; tone: 'over' | 'ask' | 'plain'; text: string; action: string; onClick: () => void };

export function LogPage({ onAddAccount, children }: { onAddAccount: () => void; /** Messages, shown just above the box. */ children: ReactNode }) {
  const { status, logs, bills, today, accounts, categoryById } = useStore();
  const month = useMonth(today.slice(0, 7));
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Log | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState<string | null>(null);
  const [onlyUnsorted, setOnlyUnsorted] = useState(false);
  const [showsAllNeeds, setShowsAllNeeds] = useState(false);

  const page = useRef<HTMLElement>(null);
  // A new entry can land above or below what is on screen.
  useEffect(() => {
    page.current?.querySelector('.fresh')?.scrollIntoView({ block: 'nearest' });
  }, [fresh, logs]);

  const spent = useMemo(() => logs.filter(inMonth(today.slice(0, 7))).reduce((sum, l) => sum + spending(l), 0), [logs, today]);
  const unsorted = logs.filter(l => l.needsCategory);
  // The last one was just sorted, so the filter has nothing left to show.
  const isUnsortedView = onlyUnsorted && unsorted.length > 0;

  const needs: Need[] = [];
  if (month) {
    const over = month.budgeted > 0 ? visibleCategories(month).filter(c => c.balance < 0) : [];
    if (over.length) {
      const total = inr(over.reduce((sum, c) => sum - c.balance, 0));
      needs.push({
        id: 'over', icon: 'warning', tone: 'over', text: over.length === 1 ? `${over[0]!.name} is ${total} over` : `${over.length} categories are ${total} over`,
        action: 'Cover', onClick: () => go(over.length === 1 ? href('budget', month.month, over[0]!.id) : '#/budget'),
      });
    }
    if (month.toBudget < 0 && month.budgeted > 0) needs.push({ id: 'ready', icon: 'warning', tone: 'over', text: `You assigned ${inr(-month.toBudget)} more than you have`, action: 'Fix', onClick: () => go('#/budget') });
  }
  if (unsorted.length && !isUnsortedView) {
    needs.push({
      id: 'unsorted', icon: 'category', tone: 'ask', text: unsorted.length === 1 ? '1 entry needs a category' : `${unsorted.length} entries need a category`,
      action: 'Sort', onClick: () => setOnlyUnsorted(true),
    });
  }
  for (const b of bills.filter(b => !b.done && !b.auto && daysUntil(b.nextDate, today) <= 2)) {
    needs.push({
      id: b.id, icon: 'repeat', tone: daysUntil(b.nextDate, today) < 0 ? 'over' : 'plain', text: `${b.name}, ${inr(b.amount)}. ${dueLabel(b.nextDate, today)}`,
      action: b.isIncome ? 'Received' : 'Paid', onClick: () => setPaying(b),
    });
  }
  if (month && month.toBudget > 0) needs.push({ id: 'ready', icon: 'budget', tone: 'ask', text: `${inr(month.toBudget)} is ready to assign`, action: 'Assign', onClick: () => go('#/budget') });

  const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = useMemo(() => {
    if (!words.length && !isUnsortedView) return logs;
    const names = new Map(accounts.map(a => [a.id, a.name]));
    return logs.filter(l => {
      if (isUnsortedView && !l.needsCategory) return false;
      const hay = [l.item, l.payee, l.category && categoryById.get(l.category)?.name, names.get(l.accountId), l.toAccountId && names.get(l.toAccountId), String(l.amount / 100), l.date]
        .filter(Boolean).join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    });
  }, [logs, words.join(' '), isUnsortedView, accounts, categoryById]);
  const isFiltered = words.length > 0 || isUnsortedView;

  return (
    <div className="log-page" data-composing={text.trim() ? true : undefined}>
      <header className="top-bar">
        <h1 className="brand"><Icon name="mark" />{APP_NAME}</h1>
        {logs.length > 0 && <p className="month-spent"><strong>{inr(spent)}</strong> spent in {monthLabel(today.slice(0, 7), today, 'short')}</p>}
        <div className="top-bar-actions">
          {logs.length > 0 && (
            <button type="button" className="icon-button" aria-label="Search" aria-expanded={query !== null} onClick={() => setQuery(query === null ? '' : null)}>
              <Icon name={query === null ? 'search' : 'close'} />
            </button>
          )}
          <SettingsButton />
        </div>
      </header>

      <div className="dock">
        {status === 'ready' && (
          <QuickLog text={text} onText={setText} onSaved={ids => setFresh(new Set(ids))} onAddAccount={onAddAccount} autoFocus={matchMedia('(hover: hover)').matches} />
        )}
      </div>

      <main ref={page} className="page">
        {query !== null && (
          <label className="search">
            <Icon name="search" />
            <input autoFocus type="search" aria-label="Search entries" placeholder="Shop, category, account or amount" value={query} onChange={e => setQuery(e.target.value)} />
          </label>
        )}

        {!isFiltered && <UpdateCard />}
        {!isFiltered && needs.length > 0 && logs.length > 0 && (
          <section className="needs" aria-label="Needs attention">
            <ul className="group">
              {needs.slice(0, showsAllNeeds ? undefined : SHOWN_NEEDS).map(n => (
                <li key={n.id}>
                  <button type="button" className={`need need-${n.tone}`} onClick={n.onClick}>
                    <Icon name={n.icon} /><span>{n.text}</span><span className="need-action">{n.action}</span>
                  </button>
                </li>
              ))}
            </ul>
            {needs.length > SHOWN_NEEDS && !showsAllNeeds && (
              <button type="button" className="button text" onClick={() => setShowsAllNeeds(true)}>Show {needs.length - SHOWN_NEEDS} more</button>
            )}
          </section>
        )}

        {isUnsortedView && (
          <div className="filter-note">
            <p>Pick a category for each, so your budget counts it.</p>
            <button type="button" className="button tonal" onClick={() => setOnlyUnsorted(false)}>Show all entries</button>
          </div>
        )}

        {status === 'ready' && logs.length === 0 && (
          <Empty title="Say it the way you’d text a friend">
            <p>Type it, dictate it with your keyboard’s mic, or paste a message from your bank. You check it before anything is saved.</p>
            <ul className="examples">
              {EXAMPLES.map(example => (
                <li key={example}><button type="button" className="suggestion" onClick={() => setText(example)}>{example}</button></li>
              ))}
            </ul>
          </Empty>
        )}
        {isFiltered && found.length === 0 && <p className="hint">Nothing matches “{query}”.</p>}
        <Ledger logs={found} onOpen={setEditing} fresh={fresh} />
      </main>
      {children}

      {editing && <EditSheet key={editing.id} log={editing} onClose={() => setEditing(null)} onSaved={id => setFresh(new Set([id]))} />}
      {paying && <PaySheet bill={paying} onClose={() => setPaying(null)} />}
    </div>
  );
}
