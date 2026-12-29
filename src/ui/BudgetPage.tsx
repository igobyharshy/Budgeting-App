import { useEffect, useState } from 'react';

import { addMonths, allCategories, shortBy, standing, visibleCategories } from '../budget/plan';
import * as engine from '../engine';
import type { BudgetMonth, CategoryMonth, GroupMonth } from '../engine';
import { ArrangeSheet, AssignSheet, HoldSheet, MoveSheet } from './BudgetSheets';
import { CategoryPane } from './CategoryPane';
import { inr, monthLabel, paiseToText, textToSigned } from './format';
import { CategoryIcon, Icon } from './Icon';
import { Bar, Empty, SettingsButton, TopBar } from './parts';
import { go, href, link } from './router';
import { useMonth, useStore } from './store';

type Open = 'assign' | 'hold' | 'arrange' | { cover: string } | null;

/** How far ahead there is any point in planning. */
const MONTHS_AHEAD = 12;

export function BudgetPage({ month: monthKey, categoryId }: { month: string; categoryId?: string }) {
  const { today, version } = useStore();
  const thisMonth = today.slice(0, 7);
  const key = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey) ? monthKey : thisMonth;
  const month = useMonth(key);
  // Keeps the page still while the next month loads.
  const [shown, setShown] = useState<BudgetMonth | null>(null);
  useEffect(() => {
    if (month) setShown(month);
  }, [month]);
  const [open, setOpen] = useState<Open>(null);
  const [first, setFirst] = useState(key);
  useEffect(() => {
    void engine.monthBounds().then(b => setFirst(b.first));
  }, [version]);

  const data = month ?? shown;
  const chosen = categoryId && data ? allCategories(data).find(c => c.id === categoryId) : undefined;
  const isPlain = key === thisMonth;
  const toMonth = (m: string) => go(m === thisMonth && !categoryId ? '#/budget' : href('budget', m, categoryId), { replace: true });

  return (
    <main className="split" data-detail={chosen ? true : undefined}>
      <div className="split-main">
        <TopBar title="Budget">
          <button type="button" className="icon-button" aria-label="Edit categories" onClick={() => setOpen('arrange')}><Icon name="tune" /></button>
          <SettingsButton />
        </TopBar>
        <div className="page">
          <div className="month-switch">
            <button type="button" className="icon-button" aria-label="Previous month" disabled={key <= first} onClick={() => toMonth(addMonths(key, -1))}><Icon name="previous" /></button>
            <h2 aria-live="polite">{monthLabel(key, today)}</h2>
            <button type="button" className="icon-button" aria-label="Next month" disabled={key >= addMonths(thisMonth, MONTHS_AHEAD)} onClick={() => toMonth(addMonths(key, 1))}><Icon name="next" /></button>
            {!isPlain && <button type="button" className="button text" onClick={() => toMonth(thisMonth)}>This month</button>}
          </div>
          {data && (
            <>
              <Ready month={data} onAssign={() => setOpen('assign')} onHold={() => setOpen('hold')} onFix={() => setOpen({ cover: 'ready' })} />
              <Overspent month={data} onCover={id => setOpen({ cover: id })} />
              {data.groups.filter(g => !g.hidden && g.categories.some(c => !c.hidden)).map(g => (
                <BudgetGroup key={g.id} group={g} month={data} chosenId={chosen?.id} />
              ))}
              {!visibleCategories(data).length && (
                <Empty title="No categories yet">
                  <p>A category is a job for your money, such as groceries or a trip.</p>
                  <button type="button" className="button filled" onClick={() => setOpen('arrange')}>Add categories</button>
                </Empty>
              )}
            </>
          )}
        </div>
      </div>
      {chosen && data && <CategoryPane key={chosen.id} category={chosen} month={data} />}

      {open === 'assign' && data && <AssignSheet month={data} onClose={() => setOpen(null)} />}
      {open === 'hold' && data && <HoldSheet month={data} onClose={() => setOpen(null)} />}
      {open === 'arrange' && <ArrangeSheet onClose={() => setOpen(null)} />}
      {open && typeof open === 'object' && data && <MoveSheet month={data} coverId={open.cover} onClose={() => setOpen(null)} />}
    </main>
  );
}

function Ready({ month, onAssign, onHold, onFix }: { month: BudgetMonth; onAssign: () => void; onHold: () => void; onFix: () => void }) {
  const tone = month.toBudget > 0 ? 'some' : month.toBudget < 0 ? 'over' : 'none';
  // Someone who only logs has assigned nothing, so nothing was assigned too much.
  const isUncovered = tone === 'over' && month.budgeted === 0;
  const nextMonth = monthLabel(addMonths(month.month, 1), addMonths(month.month, 1));
  return (
    <section className={`ready ready-${tone}`} aria-label="Ready to assign">
      <div>
        <p className="ready-label">{isUncovered ? 'Spent more than you had assigned' : tone === 'over' ? 'Assigned more than you have' : tone === 'none' && month.budgeted > 0 ? 'Every rupee has a job' : 'Ready to assign'}</p>
        <p className="ready-amount">{inr(Math.abs(month.toBudget))}</p>
        {isUncovered && <p className="ready-note">Add what is in your accounts, or log income, and it is covered.</p>}
        {!isUncovered && month.lastMonthOverspent < 0 && <p className="ready-note">After covering {inr(-month.lastMonthOverspent)} overspent last month.</p>}
        {month.held > 0 && (
          <p className="ready-note">{inr(month.held)} kept for {nextMonth}. <button type="button" className="inline-link" onClick={onHold}>Change</button></p>
        )}
      </div>
      <div className="ready-actions">
        {tone === 'some' && <button type="button" className="button filled" onClick={onAssign}>Assign</button>}
        {tone === 'some' && !month.held && <button type="button" className="button text" onClick={onHold}>Keep for {nextMonth}</button>}
        {isUncovered && <button type="button" className="button filled-danger" onClick={() => go('#/accounts')}>Open accounts</button>}
        {tone === 'over' && !isUncovered && <button type="button" className="button filled-danger" onClick={onFix}>Take some back</button>}
      </div>
    </section>
  );
}

function Overspent({ month, onCover }: { month: BudgetMonth; onCover: (id: string) => void }) {
  const over = visibleCategories(month).filter(c => c.balance < 0);
  if (!over.length || month.budgeted === 0) return null;
  const [first] = over;
  const total = over.reduce((sum, c) => sum - c.balance, 0);
  return (
    <section className="notice" aria-label="Overspending">
      <Icon name="warning" />
      <p>{over.length === 1 ? `${first!.name} is ${inr(total)} over.` : `${over.length} categories are ${inr(total)} over in total.`} Move money in from somewhere you can spare it.</p>
      <button type="button" className="button text" onClick={() => onCover(first!.id)}>Cover{over.length > 1 ? ` ${first!.name}` : ''}</button>
    </section>
  );
}

function BudgetGroup({ group, month, chosenId }: { group: GroupMonth; month: BudgetMonth; chosenId?: string }) {
  const categories = group.categories.filter(c => !c.hidden);
  return (
    <section className="budget-group" aria-label={group.name}>
      <header>
        <h3>{group.name}</h3>
        <span className="col" data-label="Assigned">{inr(categories.reduce((s, c) => s + c.budgeted, 0))}</span>
        <span className="col" data-label="Spent">{inr(categories.reduce((s, c) => s - c.spent, 0))}</span>
        <span className="col col-left" data-label="Available">{inr(categories.reduce((s, c) => s + c.balance, 0))}<span className="sr-only"> available</span></span>
      </header>
      <ul className="group">
        {categories.map(c => <BudgetRow key={c.id} category={c} month={month} isChosen={c.id === chosenId} />)}
      </ul>
    </section>
  );
}

export function toneOf(c: CategoryMonth): 'good' | 'short' | 'over' | 'plain' {
  return ({ overspent: 'over', short: 'short', funded: 'good', plain: 'plain' } as const)[standing(c)];
}

export function describe(c: CategoryMonth): string {
  const had = c.balance - c.spent;
  if (c.balance < 0) return had > 0 ? `${inr(-c.spent)} spent of ${inr(had)}` : `${inr(-c.spent)} spent, nothing assigned`;
  if (shortBy(c) > 0) return `Needs ${inr(shortBy(c))} more`;
  if (c.spent < 0) return `${inr(-c.spent)} spent of ${inr(had)}`;
  return c.needed !== null ? 'Funded' : had > 0 ? 'Nothing spent yet' : 'Nothing assigned';
}

function BudgetRow({ category: c, month, isChosen }: { category: CategoryMonth; month: BudgetMonth; isChosen: boolean }) {
  const had = c.balance - c.spent;
  // Red means a plan was broken. Before there is one, it is only spending.
  const isPlanned = month.budgeted > 0 || c.balance - c.spent !== 0;
  const tone = isPlanned || c.balance >= 0 ? toneOf(c) : 'plain';
  // Fills up while a target is short; then shows how much has been used.
  const share = tone === 'short' ? c.budgeted / (c.needed || 1) : had > 0 ? -c.spent / had : c.spent < 0 ? 1 : 0;
  return (
    <li className={isChosen ? 'budget-row chosen' : 'budget-row'}>
      <a className="budget-link" aria-current={isChosen || undefined} {...link(href('budget', month.month, c.id))}>
        <CategoryIcon icon={c.icon} hue={c.hue} />
        <span className="budget-text">
          <span className="budget-name">{c.name}</span>
          <Bar share={share} tone={tone} />
          <small className={tone === 'over' ? 'over' : tone === 'short' ? 'short' : undefined}>{describe(c)}</small>
        </span>
        <span className={`available available-${tone === 'over' ? 'over' : c.balance > 0 ? 'some' : 'none'}`}>{inr(c.balance)}<span className="sr-only"> available</span></span>
      </a>
      <span className="col col-assign"><InlineAssign category={c} month={month} /></span>
      <span className="col">{inr(-c.spent)}</span>
    </li>
  );
}

/** On wide screens the assigned amount is typed right in the table. */
function InlineAssign({ category: c, month }: { category: CategoryMonth; month: BudgetMonth }) {
  const save = useAssign(month);
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const amount = text === null ? null : textToSigned(text);
    setText(null);
    if (amount !== null) void save(c, amount);
  };
  return (
    <input
      aria-label={`Assigned to ${c.name}`}
      inputMode="decimal"
      autoComplete="off"
      value={text ?? inr(c.budgeted)}
      onFocus={e => {
        const input = e.currentTarget;
        setText(paiseToText(c.budgeted));
        requestAnimationFrame(() => input.select());
      }}
      onChange={e => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setText(paiseToText(c.budgeted));
          requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur());
        }
      }}
    />
  );
}

export function useAssign(month: BudgetMonth) {
  const { change } = useStore();
  return async (c: CategoryMonth, amount: number) => {
    if (amount === c.budgeted) return true;
    return change(
      `${c.name} now has ${inr(c.balance + amount - c.budgeted)}.`,
      () => engine.assign(month.month, [{ categoryId: c.id, amount }]),
      () => engine.assign(month.month, [{ categoryId: c.id, amount: c.budgeted }]),
    );
  };
}
