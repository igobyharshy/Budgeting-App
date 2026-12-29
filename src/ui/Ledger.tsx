import { useMemo, useState } from 'react';

import { spending } from '../budget/plan';
import * as engine from '../engine';
import type { Log } from '../engine/types';
import { useIsPC } from './device';
import { otherParty } from './draft';
import { dayLabel, inr, timeLabel } from './format';
import { CategoryIcon, Icon } from './Icon';
import { useMenu } from './Menu';
import { useStore } from './store';

const PAGE = 100;

type Props = {
  logs: Log[];
  onOpen: (log: Log) => void;
  fresh?: ReadonlySet<string>;
  /** Shows moves as in or out of this account. */
  accountId?: string;
  /** The one that is open beside the list. */
  chosenId?: string;
  /** The page already says which category they are in. */
  isOneCategory?: boolean;
};

export function Ledger({ logs, onOpen, fresh, accountId, chosenId, isOneCategory }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const days = useMemo(() => {
    const byDay = new Map<string, Log[]>();
    for (const log of logs) {
      const day = byDay.get(log.date);
      if (day) day.push(log);
      else byDay.set(log.date, [log]);
    }
    // Whole days only, so a day's total always matches the rows under it.
    let shown = 0;
    return [...byDay].filter(([, list]) => {
      const fits = shown < limit;
      shown += list.length;
      return fits;
    });
  }, [logs, limit]);
  const shown = days.reduce((n, [, list]) => n + list.length, 0);

  const isPC = useIsPC();

  return (
    <div className={accountId ? 'ledger rows ledger-account' : 'ledger rows'}>
      {isPC && days.length > 0 && (
        <p className="ledger-head" aria-hidden="true">
          <span>Entry</span><span className="col-what">Category</span>{!accountId && <span className="col-account">Account</span>}<span className="col-time">Time</span><span className="col-amount">Amount</span>
        </p>
      )}
      {days.map(([day, list]) => {
        const spent = list.reduce((sum, log) => sum + spending(log), 0);
        return (
          <section key={day} aria-label={dayLabel(day)}>
            <h2>
              <span>{dayLabel(day)}</span>
              {!accountId && spent !== 0 && <span className="day-total">{inr(spent)}</span>}
            </h2>
            <ul className="group">
              {list.map(log => (
                <li key={log.id} className={fresh?.has(log.id) ? 'fresh' : undefined}>
                  <Row log={log} accountId={accountId} onOpen={onOpen} isChosen={log.id === chosenId} isOneCategory={isOneCategory} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {shown < logs.length && (
        <button type="button" className="button text older" onClick={() => setLimit(limit + PAGE)}>Show older</button>
      )}
    </div>
  );
}

function Row({ log, accountId, onOpen, isChosen, isOneCategory }: { isOneCategory?: boolean; log: Log; accountId?: string; onOpen: (log: Log) => void; isChosen: boolean }) {
  const { categoryById, accountById, change } = useStore();
  const isPC = useIsPC();
  const { onContextMenu, menu } = useMenu(log.item || 'Transfer', () => [
    { icon: 'edit', label: 'Edit', onClick: () => onOpen(log) },
    { icon: 'remove', label: 'Delete', danger: true, onClick: () => void change(`Deleted ${log.item || 'entry'}.`, () => engine.removeLogs([log.id]), log.isAdjustment ? undefined : () => engine.saveLogs([log])) },
  ]);
  const category = log.category ? categoryById.get(log.category) : undefined;
  const name = (id: string | null) => (id && accountById.get(id)?.name) || 'Closed account';
  const isIn = log.type === 'income' || log.type === 'refund' || (log.type === 'transfer' && accountId !== undefined && accountId === log.toAccountId);

  const what = log.isAdjustment ? 'Matches your real balance'
    : log.needsCategory ? 'Needs a category'
    : log.type === 'transfer' ? (accountId ? (isIn ? `From ${name(log.accountId)}` : `To ${name(log.toAccountId)}`) : `${name(log.accountId)} to ${name(log.toAccountId)}`)
    : log.type === 'income' ? 'Income'
    : category && isOneCategory ? (log.type === 'refund' ? 'Refund' : null)
    : category ? `${log.type === 'refund' ? 'Refund, ' : ''}${category.name}`
    : null;
  const time = log.time && timeLabel(log.time);
  // A transfer already names both.
  const account = !accountId && log.type !== 'transfer' && name(log.accountId);

  return (
    <>
      <button type="button" className="row" data-row onClick={() => onOpen(log)} onContextMenu={isPC ? onContextMenu : undefined} aria-current={isChosen || undefined}>
        {category ? <CategoryIcon icon={category.icon} hue={category.hue} /> : (
          <span className={log.needsCategory ? 'tile tile-m tile-ask' : 'tile tile-m tile-neutral'} aria-hidden="true">
            <Icon name={log.needsCategory ? 'category' : log.type === 'transfer' ? 'move' : log.isAdjustment ? 'tune' : 'cash'} />
          </span>
        )}
        <span className="row-text">
          <span className="row-item">{log.item || 'Transfer'}{otherParty(log) && <small> {otherParty(log)}</small>}</span>
          <span className="row-detail">
            {what && <span className={`col-what${log.needsCategory ? ' ask' : ''}${log.type === 'transfer' ? ' col-wide' : ''}`}>{what}</span>}
            {isPC ? <>{account && <span className="col-account">{account}</span>}{time && <span className="col-time">{time}</span>}</>
              : (time || account) && <span>{[time, account].filter(Boolean).join(', ')}</span>}
          </span>
        </span>
        <span className={`row-amount ${log.type}${isIn ? ' in' : ''}`}>
          {isIn ? '+' : log.isAdjustment ? '-' : ''}{inr(log.amount)}
        </span>
      </button>
      {menu}
    </>
  );
}
