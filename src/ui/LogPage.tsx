import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { APP_NAME } from '../app.config';
import { inMonth, isIncome, spending, visibleCategories } from '../budget/plan';
import type { Bill, BudgetMonth, Log } from '../engine';
import { PaySheet } from './BillSheets';
import { overspent } from './BudgetPage';
import { AssignSheet, MoveSheet } from './BudgetSheets';
import { SortList } from './SortList';
import { useIsPC } from './device';
import { EditSheet, EntryEditor } from './EditSheet';
import { daysUntil, dueLabel, inr, monthLabel } from './format';
import { CategoryIcon, Icon } from './Icon';
import type { IconName } from './Icon';
import { Ledger } from './Ledger';
import { Empty, SettingsButton, TopBar } from './parts';
import { QuickLog } from './QuickLog';
import { go, href, link } from './router';
import { useMonth, useStore } from './store';
import { UpdateCard } from './Updates';

const EXAMPLES = ['Auto 80 cash', 'Lunch 240 with my SBI card', '2 coffees 180 each, HDFC credit card', 'Kal petrol 500 cash'];
const SHOWN_NEEDS = 3;

/** In the address, for the entries that still need a category. */
export const UNSORTED = 'unsorted';

type Need = { id: string; icon: IconName; tone: 'over' | 'ask' | 'plain'; text: string; action: string; onClick: () => void };

export function LogPage({ entryId, onAddAccount, children }: { /** Opened from Find. */ entryId?: string; onAddAccount: () => void; /** Messages, shown just above the box. */ children: ReactNode }) {
  const { status, logs, bills, today, accounts, categoryById } = useStore();
  const isPC = useIsPC();
  const month = useMonth(today.slice(0, 7));
  const { draft: text, setDraft: setText } = useStore();
  const [isAssigning, setIsAssigning] = useState(false);
  const [covering, setCovering] = useState<string | null>(null);
  const [editing, setEditing] = useState<(Log & { openedAs?: string }) | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState<string | null>(null);
  const [onlyUnsorted, setOnlyUnsorted] = useState(false);
  const [showsAllNeeds, setShowsAllNeeds] = useState(false);

  useEffect(() => {
    if (!entryId) return;
    if (entryId === UNSORTED) setOnlyUnsorted(true);
    else setEditing(logs.find(l => l.id === entryId) ?? null);
    go('#/', { replace: true });
  }, [entryId]);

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
    const over = month.budgeted > 0 ? overspent(month) : [];
    if (over.length) {
      needs.push({
        id: 'over', icon: 'warning', tone: 'over', text: `${over[0]!.name} is ${inr(-over[0]!.balance)} over${over.length > 1 ? `, and ${over.length - 1} more` : ''}`,
        action: 'Cover', onClick: () => setCovering(over[0]!.id),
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
  if (month && month.toBudget > 0) needs.push({ id: 'ready', icon: 'budget', tone: 'ask', text: `${inr(month.toBudget)} is ready to assign`, action: 'Assign', onClick: () => (isPC ? go('#/budget') : setIsAssigning(true)) });

  // One more line takes no more room than the button that would hide it.
  const shownNeeds = needs.slice(0, showsAllNeeds || needs.length === SHOWN_NEEDS + 1 ? undefined : SHOWN_NEEDS);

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

  const search = (
    <label className="search">
      <Icon name="search" />
      <input
        autoFocus={!isPC} type="search" aria-label="Search entries" placeholder={isPC ? 'Search entries' : 'Shop, category, account or amount'} title={isPC ? 'Search entries (/)' : undefined} data-key="/"
        value={query ?? ''} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { setQuery(isPC ? '' : null); e.currentTarget.blur(); } }}
      />
    </label>
  );
  const needsList = needs.length > 0 && logs.length > 0 && (
    <section className="needs" aria-label="Needs attention">
      {isPC && <h2>To do</h2>}
      <ul className="group">
        {shownNeeds.map(n => (
          <li key={n.id}>
            <button type="button" className={`need need-${n.tone}`} onClick={n.onClick}>
              <Icon name={n.icon} /><span>{n.text}</span><span className="need-action">{n.action}</span>
            </button>
          </li>
        ))}
      </ul>
      {needs.length > shownNeeds.length && (
        <button type="button" className="button text" onClick={() => setShowsAllNeeds(true)}>Show {needs.length - shownNeeds.length} more</button>
      )}
    </section>
  );

  return (
    <div className="log-page" data-composing={text.trim() ? true : undefined}>
      <TopBar title={isPC ? 'Log' : <span className="brand"><Icon name="mark" />{APP_NAME}</span>}>
        {isPC ? search : (
          <div className="top-bar-actions">
            {logs.length > 0 && (
              <button type="button" className="icon-button" aria-label="Search" aria-expanded={query !== null} onClick={() => setQuery(query === null ? '' : null)}>
                <Icon name={query === null ? 'search' : 'close'} />
              </button>
            )}
            <SettingsButton />
          </div>
        )}
      </TopBar>

      <div className="dock">
        {status === 'ready' && (
          <QuickLog text={text} onText={setText} onSaved={ids => setFresh(new Set(ids))} onAddAccount={onAddAccount} autoFocus={isPC} />
        )}
      </div>

      <main ref={page} className="page">
        {/* What needs doing stands above the list, so both arrive together. */}
        {(isPC || month) && <>
        {!isPC && query !== null && search}
        {!isPC && !isFiltered && logs.length > 0 && (
          <a className="month-line" {...link('#/insights')}>
            <span><strong>{inr(spent)}</strong> spent in {monthLabel(today.slice(0, 7), today)}</span><span className="month-line-to">Insights<Icon name="next" /></span>
          </a>
        )}
        {!isPC && !isFiltered && <UpdateCard />}
        {!isPC && !isFiltered && needsList}

        {isUnsortedView && (
          <div className="filter-note">
            <p>Pick a category for each, so your budget counts it.</p>
            <button type="button" className="button tonal" onClick={() => setOnlyUnsorted(false)}>Show all entries</button>
          </div>
        )}

        {status === 'ready' && logs.length === 0 && (
          <Empty title="Say it the way you’d text a friend">
            <p>Type it, dictate it with your keyboard’s mic, or paste a message from your bank. You check it before anything is logged.</p>
            <ul className="examples">
              {EXAMPLES.map(example => (
                <li key={example}><button type="button" className="suggestion" onClick={() => setText(example)}>{example}</button></li>
              ))}
            </ul>
          </Empty>
        )}
        {isFiltered && found.length === 0 && (
          <div className="filter-note">
            <p>{words.length ? `Nothing matches “${query}”.` : 'Every entry has a category now.'}</p>
            <button type="button" className="button tonal" onClick={() => { setQuery(isPC ? '' : null); setOnlyUnsorted(false); }}>{words.length ? 'Clear search' : 'Show all entries'}</button>
          </div>
        )}
        {isUnsortedView && !words.length ? <SortList logs={found} onOpen={setEditing} /> : <Ledger logs={found} onOpen={setEditing} fresh={fresh} chosenId={editing?.id} />}
        </>}
      </main>
      {isPC && (
        <aside className="pane" aria-label={editing ? 'Edit entry' : 'This month'}>
          {editing ? (
            <>
              <header className="pane-head">
                <h2>{editing.isAdjustment ? 'Balance adjustment' : 'Edit entry'}</h2>
                <button type="button" className="icon-button" aria-label="Close" title="Close (Esc)" data-key="Escape" onClick={() => setEditing(null)}><Icon name="close" /></button>
              </header>
              {/* The entry gets a new id when it changes, and the form must not start over then. */}
              <div className="pane-body"><EntryEditor key={editing.openedAs ?? editing.id} log={editing} onClose={() => setEditing(null)} onSaved={id => setEditing(old => old && { ...old, openedAs: old.openedAs ?? old.id, id })} /></div>
            </>
          ) : <MonthPane month={month} spent={spent} needs={needsList} />}
        </aside>
      )}
      {children}

      {!isPC && editing && <EditSheet key={editing.id} log={editing} onClose={() => setEditing(null)} onSaved={id => setFresh(new Set([id]))} />}
      {covering && month && <MoveSheet month={month} coverId={covering} onClose={() => setCovering(null)} />}
      {isAssigning && month && <AssignSheet month={month} onClose={() => setIsAssigning(false)} />}
      {paying && <PaySheet bill={paying} onClose={() => setPaying(null)} />}
    </div>
  );
}

const SHOWN_CATEGORIES = 10;

/** What a computer has room for next to the list: what to do, and what is left. */
function MonthPane({ month, spent, needs }: { month: BudgetMonth | null; spent: number; needs: ReactNode }) {
  const { today, logs } = useStore();
  const thisMonth = today.slice(0, 7);
  const income = logs.filter(inMonth(thisMonth)).filter(isIncome).reduce((sum, l) => sum + l.amount, 0);
  const used = month ? visibleCategories(month).filter(c => c.budgeted !== 0 || c.spent !== 0 || c.balance !== 0) : [];
  const isPlanned = (month?.budgeted ?? 0) > 0;
  return (
    <>
      <header className="pane-head"><h2>{monthLabel(thisMonth, today)}</h2></header>
      {month && <div className="pane-body">
        {needs}
        <section className="month-facts" aria-label="This month">
          <p className="big">{inr(spent)}</p>
          <p className="figure-label">spent</p>
          <dl className="facts">
            <div><dt>Income</dt><dd>{inr(income)}</dd></div>
          </dl>
        </section>
        {used.length > 0 && (
          <section className="left-list">
            <h2><span>Category</span><span>{isPlanned ? 'Left' : 'Spent'}</span></h2>
            <ul className="rows">
              {used.slice(0, SHOWN_CATEGORIES).map(c => (
                <li key={c.id}>
                  <a data-row {...link(href('budget', thisMonth, c.id))}>
                    <CategoryIcon icon={c.icon} hue={c.hue} size="s" /><span className="left-name">{c.name}</span>
                    <span className={isPlanned && c.balance < 0 ? 'over' : undefined}>{inr(isPlanned ? c.balance : -c.spent)}</span>
                  </a>
                </li>
              ))}
            </ul>
            {used.length > SHOWN_CATEGORIES && <a className="inline-link" {...link('#/budget')}>All {used.length} in Budget</a>}
          </section>
        )}
      </div>}
    </>
  );
}
