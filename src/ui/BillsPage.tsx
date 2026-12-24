import { useEffect, useState } from 'react';

import { lastDay } from '../budget/plan';
import * as engine from '../engine';
import type { Bill } from '../engine';
import { BillSheet, PaySheet, REPEATS } from './BillSheets';
import { dayLabel, daysUntil, dueLabel, inr, monthLabel } from './format';
import { CategoryIcon, Icon } from './Icon';
import { Empty, SettingsButton, TopBar } from './parts';
import { useStore } from './store';

export function BillsPage() {
  const { bills, today } = useStore();
  const [isAdding, setIsAdding] = useState(false);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [editing, setEditing] = useState<Bill | null>(null);
  const [left, setLeft] = useState<{ out: number; in: number } | null>(null);
  const month = today.slice(0, 7);

  useEffect(() => {
    let isCurrent = true;
    const end = lastDay(month);
    void Promise.all(
      bills.filter(b => !b.done && b.nextDate <= end).map(async b => {
        // A weekly bill can fall in the rest of the month more than once.
        const times = b.repeat === 'once' ? 1 : Math.max(1, (await engine.billDates(b.repeat, b.date, b.nextDate, end)).length);
        return { isIncome: b.isIncome, total: b.amount * times };
      }),
    ).then(all => {
      const sum = (isIncome: boolean) => all.filter(b => b.isIncome === isIncome).reduce((s, b) => s + b.total, 0);
      if (isCurrent) setLeft({ out: sum(false), in: sum(true) });
    });
    return () => {
      isCurrent = false;
    };
  }, [bills, month]);

  const running = bills.filter(b => !b.done);
  const soon = 7;
  const sections = [
    { title: 'Late', bills: running.filter(b => daysUntil(b.nextDate, today) < 0) },
    { title: 'Next 7 days', bills: running.filter(b => daysUntil(b.nextDate, today) >= 0 && daysUntil(b.nextDate, today) <= soon) },
    { title: `Later in ${monthLabel(month, today)}`, bills: running.filter(b => daysUntil(b.nextDate, today) > soon && b.nextDate.startsWith(month)) },
    { title: 'After that', bills: running.filter(b => daysUntil(b.nextDate, today) > soon && !b.nextDate.startsWith(month)) },
  ].filter(s => s.bills.length);

  return (
    <>
      <TopBar title="Bills">
        <button type="button" className="icon-button" aria-label="Add a bill" onClick={() => setIsAdding(true)}><Icon name="add" /></button>
        <SettingsButton />
      </TopBar>
      <main className="page">
        {running.length === 0 ? (
          <Empty title="Never be surprised by a bill">
            <p>Add rent, subscriptions, EMIs and your salary. You see what is due, log it in one tap, and your budget sets the money aside.</p>
            <button type="button" className="button filled" onClick={() => setIsAdding(true)}><Icon name="add" />Add a bill</button>
          </Empty>
        ) : (
          <>
            {left && (
              <section className="pair-figures" aria-label={`Left in ${monthLabel(month, today)}`}>
                <p><small>Still to pay in {monthLabel(month, today)}</small><strong>{inr(left.out)}</strong></p>
                {running.some(b => b.isIncome) && <p><small>Still to come in</small><strong>{inr(left.in)}</strong></p>}
              </section>
            )}
            {sections.map(s => (
              <section key={s.title} className="list-section">
                <h2>{s.title}</h2>
                <ul className="group">{s.bills.map(b => <li key={b.id}><BillRow bill={b} onOpen={() => setPaying(b)} /></li>)}</ul>
              </section>
            ))}
            <div className="add-more"><button type="button" className="button tonal" onClick={() => setIsAdding(true)}><Icon name="add" />Add a bill</button></div>
          </>
        )}
      </main>
      {isAdding && <BillSheet onClose={() => setIsAdding(false)} />}
      {paying && <PaySheet bill={paying} onClose={() => setPaying(null)} onEdit={() => { setEditing(paying); setPaying(null); }} />}
      {editing && <BillSheet bill={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function BillRow({ bill: b, onOpen }: { bill: Bill; onOpen: () => void }) {
  const { today, categoryById, accountById } = useStore();
  const category = b.category ? categoryById.get(b.category) : undefined;
  const [y, m, d] = b.nextDate.split('-').map(Number) as [number, number, number];
  const isLate = b.nextDate < today;
  return (
    <button type="button" className="row bill-row" onClick={onOpen}>
      <span className={isLate ? 'date-tile late' : 'date-tile'} aria-hidden="true">
        <small>{new Date(y, m - 1, d).toLocaleDateString('en-IN', { month: 'short' })}</small>{d}
      </span>
      <span className="row-text">
        <span className="row-item">{b.name}</span>
        <span className="row-detail">
          <span className={isLate ? 'over' : undefined}>{daysUntil(b.nextDate, today) <= 6 ? dueLabel(b.nextDate, today) : dayLabel(b.nextDate)}</span>
          <span>{b.auto ? 'Logs itself' : REPEATS[b.repeat]}</span>
          <span className="wide-only">{accountById.get(b.accountId)?.name}</span>
        </span>
      </span>
      {category && <CategoryIcon icon={category.icon} hue={category.hue} size="s" />}
      <span className={b.isIncome ? 'row-amount in' : 'row-amount'}>{b.isIncome ? '+' : ''}{b.varies ? 'about ' : ''}{inr(b.amount)}</span>
    </button>
  );
}
