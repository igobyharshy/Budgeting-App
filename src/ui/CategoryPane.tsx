import { useState } from 'react';

import { inMonth, READY, shortBy } from '../budget/plan';
import * as engine from '../engine';
import type { BudgetMonth, CategoryMonth, Log, Target } from '../engine';
import { describe, toneOf, useAssign } from './BudgetPage';
import { CategorySheet, MoveSheet, TargetSheet } from './BudgetSheets';
import { EditSheet } from './EditSheet';
import { dueLabel, inr, monthLabel, paiseToText, textToSigned } from './format';
import { CategoryIcon, Icon } from './Icon';
import { Ledger } from './Ledger';
import { Bar, SwitchRow } from './parts';
import { go, goUp, href } from './router';
import { useStore } from './store';

export function targetText(target: Target, today: string, billNames: string[]): string {
  switch (target.kind) {
    case 'monthly':
      return `Add ${inr(target.amount)} every month`;
    case 'refill':
      return `Top up to ${inr(target.amount)} every month`;
    case 'by':
      return `Have ${inr(target.amount)} by ${monthLabel(target.month, today)}${target.yearly ? ', every year' : ''}`;
    case 'bills':
      return billNames.length ? `Enough for ${billNames.join(', ')}` : 'Enough for its bills';
    case 'other':
      return 'Set up in Actual';
  }
}

export function CategoryPane({ category: c, month }: { category: CategoryMonth; month: BudgetMonth }) {
  const { today, logs, bills, change } = useStore();
  const [open, setOpen] = useState<'move' | 'target' | 'edit' | null>(null);
  const [editing, setEditing] = useState<Log | null>(null);
  const [text, setText] = useState<string | null>(null);
  const save = useAssign(month);
  const carriedOver = c.balance - c.spent - c.budgeted;
  const short = shortBy(c);
  const typed = text === null ? c.budgeted : textToSigned(text);
  const entries = logs.filter(inMonth(month.month)).filter(l => l.category === c.id && l.effect !== 0);
  const ownBills = bills.filter(b => b.category === c.id && !b.done);
  const up = month.month === today.slice(0, 7) ? '#/budget' : href('budget', month.month);
  const commit = () => {
    setText(null);
    if (typed !== null) void save(c, typed);
  };

  return (
    <section className="split-detail" aria-label={c.name}>
      <header className="top-bar">
        <button type="button" className="icon-button" aria-label="Back to budget" onClick={() => goUp(up)}><Icon name="back" className="narrow-only" /><Icon name="close" className="wide-only" /></button>
        <h1><CategoryIcon icon={c.icon} hue={c.hue} size="s" />{c.name}</h1>
        <div className="top-bar-actions">
          <button type="button" className="icon-button" aria-label="Edit category" onClick={() => setOpen('edit')}><Icon name="edit" /></button>
        </div>
      </header>
      <div className="page detail">
        <section className="figure">
          <p className={c.balance < 0 ? 'big over' : 'big'}>{inr(c.balance)}</p>
          <p className="figure-label">{c.balance < 0 ? 'over' : 'available'} in {monthLabel(month.month, today)}</p>
          <Bar share={c.balance - c.spent > 0 ? -c.spent / (c.balance - c.spent) : c.spent < 0 ? 1 : 0} tone={toneOf(c)} />
          <p className="figure-note">{describe(c)}</p>
          <div className="button-row">
            {c.balance < 0
              ? <button type="button" className="button filled" onClick={() => setOpen('move')}>Cover it</button>
              : <button type="button" className="button tonal" onClick={() => setOpen('move')}><Icon name="move" />Move money</button>}
          </div>
        </section>

        <section className="sum" aria-label="How this adds up">
          {carriedOver !== 0 && <p><span>From last month</span><span>{inr(carriedOver)}</span></p>}
          <div className="sum-assign">
            <label htmlFor="assigned">Assigned</label>
            <span className="money-box">
              <span aria-hidden="true">₹</span>
              <input
                id="assigned"
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={typed === null || undefined}
                value={text ?? paiseToText(c.budgeted)}
                onFocus={e => e.currentTarget.select()}
                onChange={e => setText(e.target.value)}
                onBlur={commit}
                onKeyDown={e => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            </span>
          </div>
          <p><span>Spent</span><span>{inr(c.spent)}</span></p>
          <p className="sum-total"><span>Available</span><span>{inr(c.balance)}</span></p>
          {short > 0 && (
            <button type="button" className="suggestion" onClick={() => void save(c, c.needed!)}>
              Add {inr(short)} to reach the target
            </button>
          )}
        </section>

        <section>
          <h2>Target</h2>
          <button type="button" className="list-row boxed" onClick={() => setOpen('target')}>
            <Icon name="target" />
            <span className="list-text">
              <span>{c.target ? targetText(c.target, today, ownBills.map(b => b.name)) : 'Set a target'}</span>
              <small>{c.target ? (c.needed === null ? 'Actual can’t work this one out' : `${inr(c.needed)} this month`) : 'Say how much this needs, and see each month what is missing'}</small>
            </span>
            <Icon name="next" />
          </button>
        </section>

        {ownBills.length > 0 && (
          <section>
            <h2>Bills</h2>
            <ul className="group">
              {ownBills.map(b => (
                <li key={b.id}>
                  <button type="button" className="list-row" onClick={() => go('#/bills')}>
                    <Icon name="repeat" />
                    <span className="list-text"><span>{b.name}</span><small>{dueLabel(b.nextDate, today)}</small></span>
                    <span className="row-amount">{inr(b.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <SwitchRow
            label="Carry overspending into next month"
            detail={c.carriesOverspending ? 'If this goes under zero, next month starts under zero too.' : 'If this goes under zero, it comes out of next month’s Ready to assign.'}
            checked={c.carriesOverspending}
            onChange={on => void change(on ? `${c.name} will carry overspending.` : `${c.name} starts each month fresh.`, () => engine.setCarriesOverspending(month.month, c.id, on), () => engine.setCarriesOverspending(month.month, c.id, !on))}
          />
        </section>

        <section>
          <h2>Entries</h2>
          {entries.length ? <Ledger logs={entries} onOpen={setEditing} /> : <p className="hint">Nothing in {monthLabel(month.month, today)}.</p>}
        </section>
      </div>

      {open === 'move' && <MoveSheet month={month} coverId={c.balance < 0 ? c.id : undefined} fromId={c.balance > 0 ? c.id : READY} toId={c.balance > 0 ? undefined : c.id} onClose={() => setOpen(null)} />}
      {open === 'target' && <TargetSheet category={c} month={month} onClose={() => setOpen(null)} />}
      {open === 'edit' && <CategorySheet category={c} onClose={() => setOpen(null)} onRemoved={() => go('#/budget', { replace: true })} />}
      {editing && <EditSheet key={editing.id} log={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
