import { useMemo, useState } from 'react';

import type { Account, Log } from '../engine';
import { accountName, otherParty } from './draft';
import { dayLabel, inr, spending, timeLabel } from './format';

const PAGE = 100;

type Props = { logs: Log[]; accounts: Account[]; onOpen: (log: Log) => void; fresh: ReadonlySet<string> };

export function Ledger({ logs, accounts, onOpen, fresh }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const days = useMemo(() => {
    const byDay = new Map<string, Log[]>();
    for (const log of logs) byDay.set(log.date, [...(byDay.get(log.date) ?? []), log]);
    // Whole days only, so a day's total always matches the rows under it.
    let shown = 0;
    return [...byDay].filter(([, list]) => {
      const fits = shown < limit;
      shown += list.length;
      return fits;
    });
  }, [logs, limit]);
  const shown = days.reduce((n, [, list]) => n + list.length, 0);

  return (
    <div className="ledger">
      {days.map(([day, list]) => {
        const spent = list.reduce((sum, log) => sum + spending(log), 0);
        return (
          <section key={day} aria-label={dayLabel(day)}>
            <h2>
              <span>{dayLabel(day)}</span>
              {spent !== 0 && <span className="day-total">{inr(spent)}</span>}
            </h2>
            <ul>
              {list.map(log => (
                <li key={log.id} className={fresh.has(log.id) ? 'fresh' : undefined}>
                  <button type="button" className="row" onClick={() => onOpen(log)}>
                    <span className="row-time">{log.time ? timeLabel(log.time) : ''}</span>
                    <span className="row-item">{log.item || 'Transfer'}{otherParty(log) && <small> {otherParty(log)}</small>}</span>
                    <span className="row-detail">
                      {log.type === 'transfer' ? (
                        <span>{accountName(accounts, log.accountId)} to {accountName(accounts, log.toAccountId)}</span>
                      ) : (
                        <>
                          <span>{log.type === 'refund' ? `Refund, ${log.category ?? 'no category'}` : (log.category ?? 'No category')}</span>
                          <span>{accountName(accounts, log.accountId)}</span>
                        </>
                      )}
                    </span>
                    <span className={`row-amount ${log.type}`}>
                      {log.type === 'income' || log.type === 'refund' ? '+' : ''}
                      {inr(log.amount)}
                    </span>
                  </button>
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
