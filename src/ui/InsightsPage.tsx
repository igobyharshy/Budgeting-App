import { useEffect, useMemo, useState } from 'react';

import { addMonths, ageOfMoney, lastMonths, netWorth, spentByCategory, totalsByMonth } from '../budget/plan';
import * as engine from '../engine';
import { Columns, Line } from './charts';
import { useIsPC } from './device';
import { inr, monthLabel } from './format';
import { CategoryIcon, Icon } from './Icon';
import { Empty, MonthSwitch, TopBar } from './parts';
import { go, href, link } from './router';
import { UNSORTED } from './LogPage';
import { useStore } from './store';

const MONTHS = 6;
const shareText = (share: number) => (share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`);

/** Over whole months only: not the one that is still running, and none from before the first spending. */
function averageOf(spent: number[]): number | null {
  const whole = spent.slice(Math.max(0, spent.findIndex(v => v > 0)), -1);
  return whole.length > 1 ? whole.reduce((sum, v) => sum + v, 0) / whole.length : null;
}

export function InsightsPage({ month: asked }: { month: string }) {
  const { logs, today, version, categoryById } = useStore();
  const thisMonth = today.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= thisMonth ? asked : thisMonth;
  const [past, setPast] = useState<{ changes: { month: string; amount: number }[]; age: number | null } | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void Promise.all([engine.listMonthlyChanges(today), engine.listFlows()]).then(([changes, flows]) => {
      if (isCurrent) setPast({ changes, age: ageOfMoney(flows.filter(f => f.date <= today)) });
    });
    return () => {
      isCurrent = false;
    };
  }, [version, today]);

  const spent = useMemo(() => spentByCategory(logs, month), [logs, month]);
  const before = useMemo(() => new Map(spentByCategory(logs, addMonths(month, -1)).map(s => [s.id, s.spent])), [logs, month]);
  const total = spent.reduce((s, c) => s + c.spent, 0);
  const totalBefore = [...before.values()].reduce((s, v) => s + v, 0);
  const most = Math.max(1, ...spent.map(s => s.spent));

  const started = past?.changes.length ? past.changes.map(c => c.month).sort()[0]! : month;
  // Months from before the first entry would only draw empty bars.
  const months = lastMonths(thisMonth, MONTHS).filter(m => m >= started);
  const totals = useMemo(() => totalsByMonth(logs, months), [logs, months.join()]);
  const labels = months.map(m => monthLabel(m, m, 'short'));
  const names = months.map(m => monthLabel(m, today));
  const worth = past ? netWorth(past.changes, months) : [];
  const step = (by: number) => {
    const next = addMonths(month, by);
    go(next === thisMonth ? '#/insights' : href('insights', next), { replace: true });
  };
  const difference = total - totalBefore;

  const isPC = useIsPC();
  const monthSwitch = logs.length > 0 && (
    <MonthSwitch label={monthLabel(month, today)} onPrevious={month <= started ? null : () => step(-1)} onNext={month >= thisMonth ? null : () => step(1)} onNow={month === thisMonth ? null : () => go('#/insights', { replace: true })} />
  );

  return (
    <main className="work-page insights-page">
      <TopBar title="Insights" up="#/">{isPC && monthSwitch}</TopBar>
      <div className="page insights">
        {logs.length === 0 ? (
          <Empty title="Your spending, once there is some">
            <p>Log a few things and this page shows where the money goes, month by month.</p>
            <button type="button" className="button filled" onClick={() => go('#/')}>Log something</button>
          </Empty>
        ) : (
          <>
            <section className="card spend-card" aria-label="Spending by category">
              {!isPC && monthSwitch}
              <p className="big">{inr(total)}</p>
              <p className="figure-label">
                spent{totalBefore > 0 && month < thisMonth && difference !== 0 && `, ${inr(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than ${monthLabel(addMonths(month, -1), today)}`}
              </p>
              {spent.length === 0 ? <p className="hint">Nothing spent in {monthLabel(month, today)}.</p> : (
                <ul className="spend-list rows">
                  {spent.map(s => {
                    const c = s.id ? categoryById.get(s.id) : undefined;
                    const inside = (
                      <>
                        {c ? <CategoryIcon icon={c.icon} hue={c.hue} size="s" /> : <span className="tile tile-s tile-ask" aria-hidden="true"><Icon name="category" /></span>}
                        <span className="spend-name" title={c?.name}>{c?.name ?? 'No category'}</span>
                        <span className="spend-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, s.spent) / most * 100}%`, background: c ? `var(--category-${c.hue})` : 'var(--outline)' }} /></span>
                        <span className="spend-amount">{inr(s.spent)}</span>
                        <span className="spend-share">{s.spent > 0 && total > 0 ? shareText(s.spent / total) : ''}</span>
                      </>
                    );
                    return <li key={s.id ?? 'none'}>{c ? <a data-row {...link(href('budget', month, c.id))}>{inside}</a> : <a data-row {...link(href('log', UNSORTED))}>{inside}</a>}</li>;
                  })}
                </ul>
              )}
            </section>
            {past && (
              <>
                <section className="card">
                  <h2>Income and spending</h2>
                  <Columns chosen={months.indexOf(month)} label={`Income and spending for ${months.length} months`} labels={labels} names={names}
                    series={[{ name: 'Income', tone: 'in', values: totals.map(t => t.income) }, { name: 'Spent', tone: 'out', values: totals.map(t => t.spent), average: averageOf(totals.map(t => t.spent)) }]} />
                </section>
                <section className="card">
                  <h2>Net worth</h2>
                  {months.length < 2 ? <><p className="big">{inr(worth.at(-1)?.total ?? 0)}</p><p className="figure-label">The chart starts with your second month.</p></> : <Line chosen={months.indexOf(month)} label={`Net worth at the end of ${months.length} months`} labels={labels} names={names} name="Net worth" values={worth.map(w => w.total)} />}
                </section>
                <section className="card">
                  <h2>Age of money</h2>
                  {past.age === null
                    ? <p className="hint">Shows after ten payments: how many days money waits before you spend it.</p>
                    : <><p className="big">{past.age} {past.age === 1 ? 'day' : 'days'}</p><p className="figure-label">between getting money and spending it, over your last ten payments. {past.age >= 30 ? 'You are living on last month’s money.' : 'Past 30 days, you live on last month’s money.'}</p></>}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
