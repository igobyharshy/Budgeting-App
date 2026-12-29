import { useEffect, useState } from 'react';

import { lastDay } from '../budget/plan';
import * as engine from '../engine';
import type { Bill, Log } from '../engine';
import { BillForm, BillSheet, DeleteBill, PayForm, PaySheet, REPEATS } from './BillSheets';
import { useIsPC } from './device';
import { dayLabel, daysUntil, dueLabel, inr, monthLabel } from './format';
import { CategoryIcon, Icon } from './Icon';
import { useMenu } from './Menu';
import { Empty, SettingsButton, TopBar } from './parts';
import { go, href } from './router';
import { useStore } from './store';
import { EditSheet } from './EditSheet';

export function BillsPage({ billId }: { billId?: string }) {
  const { bills, logs, today } = useStore();
  const isPC = useIsPC();
  const chosen = isPC ? bills.find(b => b.id === billId && !b.done) : undefined;
  const [isAdding, setIsAdding] = useState(false);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [editing, setEditing] = useState<Bill | null>(null);
  const [left, setLeft] = useState<{ out: number; in: number; dates: Due[] } | null>(null);
  const month = today.slice(0, 7);

  useEffect(() => {
    let isCurrent = true;
    const end = lastDay(month);
    const until = calendarEnd(month, today);
    void Promise.all(
      bills.filter(b => !b.done && b.nextDate <= until).map(async b => {
        // A weekly bill can fall in the rest of the month more than once.
        const all = b.repeat === 'once' ? [] : await engine.billDates(b.repeat, b.date, b.nextDate, until);
        const dates = all.length ? all : [b.nextDate];
        return { bill: b, isIncome: b.isIncome, total: b.amount * dates.filter(d => d <= end).length, dates };
      }),
    ).then(all => {
      const sum = (isIncome: boolean) => all.filter(b => b.isIncome === isIncome).reduce((s, b) => s + b.total, 0);
      if (isCurrent) setLeft({ out: sum(false), in: sum(true), dates: all.flatMap(b => b.dates.map(date => ({ date, bill: b.bill }))) });
    });
    return () => {
      isCurrent = false;
    };
  }, [bills, month, today]);

  const running = bills.filter(b => !b.done);
  const settled = logs.filter(l => l.billId && l.date.startsWith(month));
  const soon = 7;
  const sections = [
    { title: 'Late', bills: running.filter(b => daysUntil(b.nextDate, today) < 0) },
    { title: 'Next 7 days', bills: running.filter(b => daysUntil(b.nextDate, today) >= 0 && daysUntil(b.nextDate, today) <= soon) },
    { title: `Later in ${monthLabel(month, today)}`, bills: running.filter(b => daysUntil(b.nextDate, today) > soon && b.nextDate.startsWith(month)) },
    { title: 'After that', bills: running.filter(b => daysUntil(b.nextDate, today) > soon && !b.nextDate.startsWith(month)) },
  ].filter(s => s.bills.length);

  useEffect(() => {
    // From a category on a phone: straight to the bill.
    if (isPC || !billId) return;
    setPaying(bills.find(b => b.id === billId) ?? null);
    go('#/bills', { replace: true });
  }, [billId, isPC]);

  const name = monthLabel(month, today);
  const figures = left && (
    <dl className="facts pair-figures" aria-label={`Left in ${name}`}>
      <div><dt>Still to pay in {name}</dt><dd>{inr(left.out)}</dd></div>
      {running.some(b => b.isIncome) && <div><dt>Still to come in</dt><dd>{inr(left.in)}</dd></div>}
    </dl>
  );
  const list = running.length === 0 ? (
    <Empty title="Never be surprised by a bill">
      <p>Add rent, subscriptions, EMIs and your salary. You see what is due, log it in one tap, and your budget sets the money aside.</p>
      <button type="button" className="button filled" onClick={() => setIsAdding(true)}><Icon name="add" />Add a bill</button>
    </Empty>
  ) : (
    <>
      {!isPC && figures}
      {isPC && <p className="bills-head" aria-hidden="true"><span>Due</span><span>Bill</span><span>Repeats</span><span>Category</span><span>Account</span><span>Amount</span></p>}
      <div className="rows">
        {sections.map(s => (
          <section key={s.title} className="list-section">
            <h2>{s.title}</h2>
            <ul className="group">{s.bills.map(b => <li key={b.id}><BillRow bill={b} isChosen={b.id === chosen?.id} onOpen={() => (isPC ? go(href('bills', b.id), { replace: Boolean(billId) }) : setPaying(b))} /></li>)}</ul>
          </section>
        ))}
        {settled.length > 0 && (
          <section className="list-section">
            <h2>Paid in {name}</h2>
            <ul className="group">{settled.map(l => <li key={l.id}><PaidRow log={l} /></li>)}</ul>
          </section>
        )}
      </div>
    </>
  );

  return (
    <main className="work-page bills-page">
      <TopBar title="Bills">
        {isPC ? <button type="button" className="button tonal" onClick={() => setIsAdding(true)}><Icon name="add" />Add a bill</button> : (
          <div className="top-bar-actions">
            <button type="button" className="icon-button" aria-label="Add a bill" onClick={() => setIsAdding(true)}><Icon name="add" /></button>
            <SettingsButton />
          </div>
        )}
      </TopBar>
      <div className="work">
        {/* The sum stands above the list, so both arrive together. */}
        <div className="page">{(isPC || left || running.length === 0) && list}</div>
        {isPC && running.length > 0 && (
          <aside className="pane" aria-label={chosen?.name ?? name}>
            {chosen ? <BillPane key={chosen.id} bill={chosen} /> : (
              <>
                <header className="pane-head"><h2>{name}</h2></header>
                <div className="pane-body">
                  <Calendar month={month} due={left?.dates ?? []} />
                  {figures}
                  <p className="pane-note">Pick a bill to log its payment or change it.</p>
                </div>
              </>
            )}
          </aside>
        )}
      </div>
      {isAdding && <BillSheet onClose={() => setIsAdding(false)} />}
      {paying && <PaySheet bill={paying} onClose={() => setPaying(null)} onEdit={() => { setEditing(paying); setPaying(null); }} />}
      {editing && <BillSheet bill={editing} onClose={() => setEditing(null)} />}
    </main>
  );
}

type Due = { date: string; bill: Bill };

function BillPane({ bill }: { bill: Bill }) {
  const close = () => go('#/bills', { replace: true });
  return (
    <>
      <header className="pane-head">
        <h2>{bill.name}</h2>
        <button type="button" className="icon-button" aria-label="Close" title="Close (Esc)" data-key="Escape" onClick={close}><Icon name="close" /></button>
      </header>
      <div className="pane-body">
        <section><h2>{bill.isIncome ? 'When it arrives' : 'When you pay'}</h2><PayForm key={bill.nextDate} bill={bill} onClose={close} /></section>
        <details className="fold">
          <summary><Icon name="edit" />Edit bill<Icon name="next" /></summary>
          <BillForm key={bill.nextDate} bill={bill} onClose={close} isPane />
        </details>
      </div>
    </>
  );
}

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const DAY = 86_400_000;
const addDays = (date: string, by: number) => new Date(Date.parse(date) + by * DAY).toISOString().slice(0, 10);
/** Two weeks ahead are always in sight, so the end of a month shows the start of the next. Ends on a Sunday. */
function calendarEnd(month: string, today: string) {
  const last = [lastDay(month), addDays(today, 13)].sort()[1]!;
  return addDays(last, (7 - new Date(`${last}T00:00Z`).getUTCDay()) % 7);
}

/** The month at a glance. Days with something due open it. */
function Calendar({ month, due }: { month: string; due: Due[] }) {
  const { today } = useStore();
  const [y, m] = month.split('-').map(Number) as [number, number];
  const blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const first = `${month}-01`;
  const days = Array.from({ length: (Date.parse(calendarEnd(month, today)) - Date.parse(first)) / DAY + 1 }, (_, i) => addDays(first, i));
  // Only what is in sight needs explaining.
  const kinds = [
    { kind: 'late', label: 'Late', isShown: due.some(d => d.date < today) },
    { kind: 'due', label: 'To pay', isShown: due.some(d => d.date >= today && !d.bill.isIncome) },
    { kind: 'in', label: 'Coming in', isShown: due.some(d => d.date >= today && d.bill.isIncome) },
  ].filter(k => k.isShown);
  return (
    <section>
    <div className="calendar" role="group" aria-label="Days with bills">
      {WEEK.map((d, i) => <span key={i} className="calendar-week" aria-hidden="true">{d}</span>)}
      {days.map((date, i) => {
        const own = due.filter(d => d.date === date);
        const style = i === 0 ? { gridColumnStart: blanks + 1 } : undefined;
        const number = Number(date.slice(8));
        const isToday = date === today;
        const isNext = date.startsWith(month) ? '' : ' calendar-next';
        if (!own.length) return <span key={date} style={style} className={`${isToday ? 'calendar-today' : ''}${isNext}`} aria-hidden="true">{number}</span>;
        const words = own.map(d => `${d.bill.name}, ${inr(d.bill.amount)}`).join('\n');
        return (
          <button
            key={date} type="button" style={style} title={words} aria-label={`${dayLabel(date)}: ${words}`}
            className={`${date < today ? 'calendar-late' : own.every(d => d.bill.isIncome) ? 'calendar-in' : own.some(d => d.bill.isIncome) ? 'calendar-both' : 'calendar-due'}${isNext}${isToday ? ' calendar-today' : ''}`}
            onClick={() => go(href('bills', own[0]!.bill.id))}
          >{number}</button>
        );
      })}
    </div>
    {kinds.length > 0 && <p className="calendar-key" aria-hidden="true">{kinds.map(k => <span key={k.kind}><i className={`calendar-${k.kind}`} />{k.label}</span>)}</p>}
    </section>
  );
}

function PaidRow({ log: l }: { log: Log }) {
  const { bills, categoryById, accountById } = useStore();
  const isPC = useIsPC();
  const category = l.category ? categoryById.get(l.category) : undefined;
  const name = bills.find(b => b.id === l.billId)?.name ?? l.item;
  const amount = <span className={l.type === 'income' ? 'row-amount in' : 'row-amount'}>{l.type === 'income' ? '+' : ''}{inr(l.amount)}</span>;
  const [isOpen, setIsOpen] = useState(false);
  const open = () => setIsOpen(true);
  const sheet = isOpen && <EditSheet log={l} onClose={() => setIsOpen(false)} />;
  if (isPC) {
    return (
      <>
      <button type="button" className="row bill-row" data-row onClick={open}>
        <span>{dayLabel(l.date)}</span><span className="row-item" title={name}>{name}</span><span />
        <span className="bill-category">{category && <><CategoryIcon icon={category.icon} hue={category.hue} size="s" /><span>{category.name}</span></>}</span>
        <span>{accountById.get(l.accountId)?.name}</span>
        {amount}
      </button>
      {sheet}
      </>
    );
  }
  return (
    <>
    <button type="button" className="row bill-row" onClick={open}>
      {category ? <CategoryIcon icon={category.icon} hue={category.hue} /> : <span className="tile tile-m" aria-hidden="true"><Icon name="check" /></span>}
      <span className="row-text"><span className="row-item">{name}</span><span className="row-detail">{dayLabel(l.date)}</span></span>
      {amount}
    </button>
    {sheet}
    </>
  );
}

function BillRow({ bill: b, onOpen, isChosen }: { bill: Bill; onOpen: () => void; isChosen: boolean }) {
  const { today, categoryById, accountById, change } = useStore();
  const isPC = useIsPC();
  const [isEditing, setIsEditing] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const { onContextMenu, menu } = useMenu(b.name, () => [
    { icon: 'check', label: b.isIncome ? 'Log as received' : 'Log as paid', onClick: onOpen },
    { icon: 'next', label: 'Skip this time', onClick: () => void change(`Skipped ${b.name} this time.`, () => engine.skipBill(b), () => engine.unskipBill(b)) },
    { icon: 'edit', label: 'Edit', onClick: () => setIsEditing(true) },
    'line',
    { icon: 'remove', label: 'Delete', danger: true, onClick: () => setIsRemoving(true) },
  ]);
  const sheets = (
    <>
      {isEditing && <BillSheet bill={b} onClose={() => setIsEditing(false)} />}
      {isRemoving && <DeleteBill bill={b} onClose={() => setIsRemoving(false)} />}
    </>
  );
  const category = b.category ? categoryById.get(b.category) : undefined;
  const [y, m, d] = b.nextDate.split('-').map(Number) as [number, number, number];
  const isLate = b.nextDate < today;
  const monthName = new Date(y, m - 1, d).toLocaleDateString('en-IN', { month: 'short' });
  const amount = <span className={b.isIncome ? 'row-amount in' : 'row-amount'}>{b.isIncome ? '+' : ''}{b.varies ? 'about ' : ''}{inr(b.amount)}</span>;
  const when = daysUntil(b.nextDate, today) <= 6 ? dueLabel(b.nextDate, today) : dayLabel(b.nextDate);
  if (isPC) {
    return (
      <>
        <button type="button" className="row bill-row" data-row aria-current={isChosen || undefined} onClick={onOpen} onContextMenu={onContextMenu}>
          <span className={isLate ? 'over' : undefined}>{when}</span>
          <span className="row-item" title={b.name}>{b.name}</span>
          <span>{b.auto ? 'Logs itself' : REPEATS[b.repeat]}</span>
          <span className="bill-category">{category && <><CategoryIcon icon={category.icon} hue={category.hue} size="s" /><span>{category.name}</span></>}</span>
          <span>{accountById.get(b.accountId)?.name}</span>
          {amount}
        </button>
        {menu}
        {sheets}
      </>
    );
  }
  return (
    <button type="button" className="row bill-row" onClick={onOpen}>
      <span className={isLate ? 'date-tile late' : 'date-tile'} aria-hidden="true"><small>{monthName}</small>{d}</span>
      <span className="row-text">
        <span className="row-item">{b.name}</span>
        <span className="row-detail">
          <span className={isLate ? 'over' : undefined}>{when}</span>
          <span>{b.auto ? 'Logs itself' : REPEATS[b.repeat]}</span>
        </span>
      </span>
      {amount}
    </button>
  );
}
