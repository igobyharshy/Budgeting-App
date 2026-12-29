import { useEffect, useState } from 'react';

import { addMonths, allCategories, inMonth, isIncome, READY, shortBy, spending, standing, visibleCategories } from '../budget/plan';
import * as engine from '../engine';
import type { BudgetMonth, CategoryMonth, GroupMonth } from '../engine';
import { ArrangeSheet, AssignSheet, CategorySheet, DeleteCategory, GroupSheet, HoldSheet, MoveSheet, usePlans } from './BudgetSheets';
import { CategoryPane } from './CategoryPane';
import { useIsPC } from './device';
import { inr, inrRounded, monthLabel, paiseToText, textToSigned } from './format';
import { CategoryIcon, Icon } from './Icon';
import { useMenu } from './Menu';
import type { MenuItem } from './Menu';
import { Bar, Empty, MonthSwitch, SettingsButton, TopBar, selectAll } from './parts';
import { go, href, link } from './router';
import { useMonth, useStore } from './store';

type Open = 'assign' | 'hold' | 'arrange' | 'group' | { cover: string } | null;

/** How far ahead there is any point in planning. */
const MONTHS_AHEAD = 12;

export function BudgetPage({ month: monthKey, categoryId }: { month: string; categoryId?: string }) {
  const { today, version } = useStore();
  const isPC = useIsPC();
  const [showsHidden, setShowsHidden] = useState(false);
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

  const nextMonthKey = addMonths(key, 1);
  const monthSwitch = (
    <MonthSwitch
      label={monthLabel(key, today)}
      onPrevious={key <= first ? null : () => toMonth(addMonths(key, -1))}
      onNext={key >= addMonths(thisMonth, MONTHS_AHEAD) ? null : () => toMonth(nextMonthKey)}
      onNow={isPlain ? null : () => toMonth(thisMonth)}
    />
  );
  const groups = data?.groups.filter(g => showsHidden || (!g.hidden && (isPC || g.categories.some(c => !c.hidden)))) ?? [];
  const hiddenCount = data?.groups.reduce((n, g) => n + (g.hidden ? Math.max(1, g.categories.length) : g.categories.filter(c => c.hidden).length), 0) ?? 0;
  const list = data && (
    <>
      <Ready month={data} onAssign={() => setOpen('assign')} onHold={() => setOpen('hold')} onFix={() => setOpen({ cover: READY })} />
      {!isPC && <Overspent month={data} onCover={id => setOpen({ cover: id })} />}
      {isPC && (
        <p className="budget-head" aria-hidden="true"><span>Category</span><span /><span>Assigned</span><span>Spent</span><span>Available</span></p>
      )}
      <div className="rows">
        {groups.map(g => <BudgetGroup key={g.id} group={g} month={data} chosenId={chosen?.id} showsHidden={showsHidden} />)}
      </div>
      {isPC && (
        <div className="budget-foot">
          <button type="button" className="button text" onClick={() => setOpen('group')}><Icon name="add" />Add a group</button>
          {hiddenCount > 0 && <button type="button" className="button text" aria-pressed={showsHidden} onClick={() => setShowsHidden(!showsHidden)}><Icon name={showsHidden ? 'hidden' : 'visible'} />{showsHidden ? 'Leave out hidden ones' : `Show ${hiddenCount} hidden`}</button>}
        </div>
      )}
      {!isPC && !visibleCategories(data).length && (
        <Empty title="No categories yet">
          <p>A category is a job for your money, such as groceries or a trip.</p>
          <button type="button" className="button filled" onClick={() => setOpen('arrange')}>Add categories</button>
        </Empty>
      )}
    </>
  );
  const sheets = (
    <>
      {open === 'assign' && data && <AssignSheet month={data} onClose={() => setOpen(null)} />}
      {open === 'hold' && data && <HoldSheet month={data} onClose={() => setOpen(null)} />}
      {open === 'arrange' && <ArrangeSheet onClose={() => setOpen(null)} />}
      {open === 'group' && <GroupSheet group={null} onClose={() => setOpen(null)} />}
      {open && typeof open === 'object' && data && <MoveSheet month={data} coverId={open.cover} onClose={() => setOpen(null)} />}
    </>
  );

  if (isPC) {
    return (
      <main className="work-page budget-page">
        <TopBar title="Budget">{monthSwitch}</TopBar>
        <div className="work">
          <div className="page">{list}</div>
          <aside className="pane" aria-label={chosen ? chosen.name : 'Plan the month'}>
            {data && (chosen
              ? <CategoryPane key={chosen.id} category={chosen} month={data} />
              : <PlanPane month={data} onCover={id => setOpen({ cover: id })} />)}
          </aside>
        </div>
        {sheets}
      </main>
    );
  }
  if (chosen && data) return <main className="work-page"><CategoryPane key={chosen.id} category={chosen} month={data} /></main>;
  return (
    <main className="work-page">
      <TopBar title="Budget">
        <div className="top-bar-actions">
          <button type="button" className="icon-button" aria-label="Edit categories" onClick={() => setOpen('arrange')}><Icon name="tune" /></button>
          <SettingsButton />
        </div>
      </TopBar>
      <div className="page">{monthSwitch}{list}</div>
      {sheets}
    </main>
  );
}

/** One click fills the month in. On a phone these are at the top of the Assign sheet. */
function PlanPane({ month, onCover }: { month: BudgetMonth; onCover: (id: string) => void }) {
  const { today, change, logs } = useStore();
  const plans = usePlans(month);
  const isPast = month.month < today.slice(0, 7);
  const over = month.budgeted > 0 ? overspent(month) : [];
  // The same numbers as on Log and Insights, with what else makes up the budget named.
  const own = logs.filter(inMonth(month.month));
  const income = own.filter(isIncome).reduce((sum, l) => sum + l.amount, 0);
  const spent = own.reduce((sum, l) => sum + spending(l), 0);
  const unsorted = own.filter(l => l.needsCategory).reduce((sum, l) => sum + spending(l), 0);
  return (
    <>
      <header className="pane-head"><h2>{isPast ? '' : 'Plan '}{monthLabel(month.month, today)}</h2></header>
      <div className="pane-body">
        {over.length > 0 && (
          <section>
            <h2>Overspent</h2>
            <ul className="group">
              {over.map(c => (
                <li key={c.id}>
                  <button type="button" className="need need-over" onClick={() => onCover(c.id)}>
                    <Icon name="warning" /><span>{c.name} is {inr(-c.balance)} over</span><span className="need-action">Cover</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!isPast && <section>
          <h2>Assign for me</h2>
          <ul className="group plans">
            {plans.map(({ id, title, detail, plan }) => (
              <li key={id}>
                <button type="button" className="list-row" disabled={!plan?.total} onClick={() => void change(
                  `Assigned ${inr(plan!.total)}.`,
                  () => engine.assign(month.month, plan!.assignments),
                  () => engine.assign(month.month, plan!.assignments.map(a => ({ categoryId: a.categoryId, amount: allCategories(month).find(c => c.id === a.categoryId)!.budgeted }))),
                )}>
                  <span className="list-text"><span>{title}</span><small>{plan?.total ? (plan.missing ? `${inr(plan.missing)} short of all of it` : detail) : month.toBudget <= 0 && plan?.missing ? 'Nothing left to assign' : detail}</small></span>
                  <span className="row-amount">{plan?.total ? inr(plan.total) : ''}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>}
        <section>
          <h2>{isPast ? 'How it went' : 'The month so far'}</h2>
          <dl className="facts">
            <div><dt>Income</dt><dd>{inr(income)}</dd></div>
            {month.income !== income && <div><dt>Opening balances</dt><dd>{inr(month.income - income)}</dd></div>}
            <div><dt>Assigned</dt><dd>{inr(month.budgeted)}</dd></div>
            <div><dt>Spent</dt><dd>{inr(spent)}</dd></div>
            {unsorted > 0 && <div><dt>Of which needs a category</dt><dd>{inr(unsorted)}</dd></div>}
          </dl>
        </section>
        {month.budgeted === 0 && !isPast && <p className="pane-note">Type in the Assigned column to give a category money. Click a category for its target, bills and entries.</p>}
      </div>
    </>
  );
}

/** Below zero with nothing assigned here: too much assigned the month before, debt from the start, or spending. */
function useShortfall(month: BudgetMonth) {
  const { today, logs } = useStore();
  const last = useMonth(addMonths(month.month, -1));
  const lastName = monthLabel(addMonths(month.month, -1), today);
  if (last && last.toBudget < 0 && last.budgeted > 0) {
    return { label: `Assigned too much in ${lastName}`, note: 'It carries over until some of it is taken back there.', action: `Open ${lastName}`, to: href('budget', last.month) };
  }
  const hasSpent = logs.some(l => spending(l) > 0);
  return {
    label: hasSpent ? 'Spent more than you had assigned' : 'You owe more than you have',
    note: 'Add what is in your accounts, or log income, and it is covered.', action: 'Open accounts', to: '#/accounts',
  };
}

function Ready({ month, onAssign, onHold, onFix }: { month: BudgetMonth; onAssign: () => void; onHold: () => void; onFix: () => void }) {
  const isPC = useIsPC();
  const isPast = month.month < useStore().today.slice(0, 7);
  const tone = month.toBudget > 0 ? 'some' : month.toBudget < 0 ? 'over' : 'none';
  // Someone who only logs has assigned nothing, so nothing was assigned too much.
  const isUncovered = tone === 'over' && month.budgeted === 0;
  const shortfall = useShortfall(month);
  const nextMonth = monthLabel(addMonths(month.month, 1), addMonths(month.month, 1));
  return (
    <section className={`ready ready-${tone}`} aria-label="Ready to assign">
      <div className="ready-main">
        <p className="ready-label">{isUncovered ? shortfall.label : tone === 'over' ? 'Assigned more than you have' : tone === 'none' && month.budgeted > 0 ? 'Every rupee has a job' : 'Ready to assign'}</p>
        <p className="ready-amount">{inr(Math.abs(month.toBudget))}</p>
        {isUncovered && <p className="ready-note">{shortfall.note}</p>}
        {!isUncovered && month.lastMonthOverspent < 0 && <p className="ready-note">After covering {inr(-month.lastMonthOverspent)} overspent last month.</p>}
        {month.held > 0 && (
          <p className="ready-note">{inr(month.held)} kept for {nextMonth}. <button type="button" className="inline-link" onClick={onHold}>Change</button></p>
        )}
      </div>
      <div className="ready-actions">
        {tone === 'some' && !isPC && !isPast && <button type="button" className="button filled" onClick={onAssign}>Assign</button>}
        {tone === 'some' && !month.held && !isPast && <button type="button" className="button text" onClick={onHold}>Keep for {nextMonth}</button>}
        {isUncovered && <button type="button" className="button filled-danger" onClick={() => go(shortfall.to)}>{shortfall.action}</button>}
        {tone === 'over' && !isUncovered && <button type="button" className="button filled-danger" onClick={onFix}>Take some back</button>}
      </div>
    </section>
  );
}

function Overspent({ month, onCover }: { month: BudgetMonth; onCover: (id: string) => void }) {
  const over = overspent(month);
  if (!over.length || month.budgeted === 0) return null;
  const [first] = over;
  const total = over.reduce((sum, c) => sum - c.balance, 0);
  return (
    <section className="notice" aria-label="Overspending">
      <Icon name="warning" />
      <p>{over.length === 1 ? `${first!.name} is ${inr(total)} over.` : `${over.length} categories are ${inr(total)} over in total, ${first!.name} the most.`} Move money in from somewhere you can spare it.</p>
      <button type="button" className="button text" onClick={() => onCover(first!.id)}>Cover{over.length > 1 ? ` ${first!.name}` : ''}</button>
    </section>
  );
}

function BudgetGroup({ group: g, month, chosenId, showsHidden }: { group: GroupMonth; month: BudgetMonth; chosenId?: string; showsHidden: boolean }) {
  const { groups, change, run } = useStore();
  const isPC = useIsPC();
  const [open, setOpen] = useState<'add' | 'edit' | null>(null);
  const categories = g.categories.filter(c => showsHidden || !c.hidden);
  const ids = groups.map(x => x.id);
  const at = ids.indexOf(g.id);
  const items = (): MenuItem[] => [
    { icon: 'add', label: 'Add a category', onClick: () => setOpen('add') },
    { icon: 'edit', label: 'Rename', onClick: () => setOpen('edit') },
    { icon: 'up', label: 'Move up', disabled: at === 0, onClick: () => void run(() => engine.moveGroup(g.id, before(ids, at, -1))) },
    { icon: 'down', label: 'Move down', disabled: at === ids.length - 1, onClick: () => void run(() => engine.moveGroup(g.id, before(ids, at, 1))) },
    'line',
    { icon: g.hidden ? 'visible' : 'hidden', label: g.hidden ? 'Show' : 'Hide', onClick: () => void change(`${g.name} is ${g.hidden ? 'back' : 'hidden'}.`, () => engine.editGroup(g.id, g.name, !g.hidden), () => engine.editGroup(g.id, g.name, g.hidden)) },
    { icon: 'remove', label: 'Delete', danger: true, disabled: g.categories.length > 0, detail: g.categories.length ? 'Only when it is empty' : undefined, onClick: () => void change(`Deleted ${g.name}.`, () => engine.removeGroup(g.id)) },
  ];
  const { openMenu, onContextMenu, menu } = useMenu(`Options for ${g.name}`, items);
  const left = categories.reduce((s, c) => s + c.balance, 0);
  const sum = (pick: (c: CategoryMonth) => number) => inr(categories.reduce((s, c) => s + pick(c), 0));
  return (
    <section className="budget-group" aria-label={g.name} data-hidden={g.hidden || undefined}>
      <header onContextMenu={isPC ? onContextMenu : undefined}>
        <h3>{g.name}{g.hidden && <small> hidden</small>}</h3>
        {isPC && (
          <>
            <span className="group-tools">
              <button type="button" className="icon-button" aria-label={`Add to ${g.name}`} title={`Add a category to ${g.name}`} onClick={() => setOpen('add')}><Icon name="add" /></button>
              <button type="button" className="icon-button" aria-label={`Options for ${g.name}`} title="More" aria-haspopup="menu" onClick={openMenu}><Icon name="more" /></button>
            </span>
            <span className="col">{sum(c => c.budgeted)}</span>
            <span className="col">{sum(c => -c.spent)}</span>
          </>
        )}
        <span className={left < 0 && month.budgeted > 0 ? 'col col-left over' : 'col col-left'}>{inr(left)}<span className="sr-only"> available</span></span>
      </header>
      <ul className="group">
        {categories.map(c => <BudgetRow key={c.id} category={c} month={month} isChosen={c.id === chosenId} />)}
      </ul>
      {menu}
      {open === 'add' && <CategorySheet groupId={g.id} onClose={() => setOpen(null)} />}
      {open === 'edit' && <GroupSheet group={g} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Most first, so the one that matters is the one that is offered. */
export const overspent = (month: BudgetMonth) => visibleCategories(month).filter(c => c.balance < 0).sort((a, b) => a.balance - b.balance);

/** Actual moves something to just before another. This finds which, for one step up or down. */
export const before = (ids: string[], i: number, by: -1 | 1) => (by === -1 ? ids[i - 1]! : (ids[i + 2] ?? null));

export function toneOf(c: CategoryMonth): 'good' | 'short' | 'over' | 'plain' {
  return ({ overspent: 'over', short: 'short', funded: 'good', plain: 'plain' } as const)[standing(c)];
}

export function describe(c: CategoryMonth, isPast = false): string {
  const had = c.balance - c.spent;
  if (c.balance < 0) return had > 0 ? `${inr(-c.spent)} spent of ${inr(had)}` : `${inr(-c.spent)} spent, nothing assigned`;
  if (shortBy(c) > 0 && !isPast) return `Needs ${inrRounded(shortBy(c))} more`;
  if (c.spent < 0) return `${inr(-c.spent)} spent of ${inr(had)}`;
  return c.needed !== null && !shortBy(c) ? 'Funded' : had > 0 ? 'Nothing spent yet' : 'Nothing assigned';
}

function BudgetRow({ category: c, month, isChosen }: { category: CategoryMonth; month: BudgetMonth; isChosen: boolean }) {
  const had = c.balance - c.spent;
  // Red means a plan was broken. Before there is one, it is only spending.
  const isPlanned = month.budgeted > 0 || c.balance - c.spent !== 0;
  // A month that is over no longer needs anything.
  const isPast = month.month < useStore().today.slice(0, 7);
  const known = isPlanned || c.balance >= 0 ? toneOf(c) : 'plain';
  const tone = isPast && known === 'short' ? 'plain' : known;
  const share = had > 0 ? -c.spent / had : c.spent < 0 ? 1 : 0;
  const isPC = useIsPC();
  const actions = useCategoryActions(c, month);
  const { onContextMenu, menu } = useMenu(c.name, actions.items);
  // The columns of a computer already say what was assigned and spent.
  const text = isPC && tone !== 'short' ? null : describe(c, isPast);
  const words = text && <small className={tone === 'over' ? 'over' : tone === 'short' ? 'short' : undefined}>{isPC && tone === 'short' ? <>Needs {inrRounded(shortBy(c))}<span className="more"> more</span></> : text}</small>;
  const left = <span className={`available available-${tone === 'over' ? 'over' : c.balance > 0 ? 'some' : 'none'}`}>{inr(c.balance)}<span className="sr-only"> available</span></span>;
  if (isPC) {
    // The amount in the row is a field of its own, so the link covers the rest and not that.
    return (
      <li className="budget-row" data-chosen={isChosen || undefined} data-hidden={c.hidden || undefined} onContextMenu={onContextMenu}>
        <a className="budget-link" data-row aria-current={isChosen || undefined} {...link(href('budget', month.month, c.id))}>
          <CategoryIcon icon={c.icon} hue={c.hue} />
          <span className="budget-name" title={c.name}>{c.name}</span>
          <span className="budget-text"><Bar share={share} isOver={tone === 'over'} />{words}</span>
        </a>
        <span className={c.budgeted ? 'col col-assign' : 'col col-assign col-zero'}><InlineAssign category={c} month={month} /></span>
        <span className={c.spent ? 'col' : 'col col-zero'}>{inr(-c.spent)}</span>
        {left}
        {menu}
        {actions.sheet}
      </li>
    );
  }
  return (
    <li className="budget-row">
      <a className="budget-link" {...link(href('budget', month.month, c.id))}>
        <CategoryIcon icon={c.icon} hue={c.hue} />
        <span className="budget-text">
          <span className="budget-name">{c.name}</span>
          <Bar share={share} isOver={tone === 'over'} />
          {words}
        </span>
        {left}
      </a>
    </li>
  );
}

/** What can be done to a category, for its right-click menu and the ⋮ in its pane. */
export function useCategoryActions(c: CategoryMonth, month: BudgetMonth) {
  const { groups, change, run } = useStore();
  const [open, setOpen] = useState<'move' | 'edit' | 'delete' | null>(null);
  const own = groups.find(g => g.id === c.groupId)?.categories.map(x => x.id) ?? [];
  const at = own.indexOf(c.id);
  const close = () => setOpen(null);
  const edit = { name: c.name, groupId: c.groupId, icon: c.icon, hue: c.hue, hidden: c.hidden };
  const items = (): MenuItem[] => [
    { icon: 'move', label: c.balance < 0 ? 'Cover it' : 'Move money', onClick: () => setOpen('move') },
    { icon: 'edit', label: 'Edit category', onClick: () => setOpen('edit') },
    'line',
    { icon: 'up', label: 'Move up', disabled: at <= 0, onClick: () => void run(() => engine.moveCategory(c.id, c.groupId, before(own, at, -1))) },
    { icon: 'down', label: 'Move down', disabled: at === own.length - 1, onClick: () => void run(() => engine.moveCategory(c.id, c.groupId, before(own, at, 1))) },
    'line',
    { icon: c.hidden ? 'visible' : 'hidden', label: c.hidden ? 'Show' : 'Hide', detail: !c.hidden && c.balance !== 0 ? `It has ${inr(c.balance)} in it` : undefined,
      onClick: () => void change(`${c.name} is ${c.hidden ? 'back' : 'hidden'}.`, () => engine.editCategory(c, { ...edit, hidden: !c.hidden }), () => engine.editCategory({ ...c, hidden: !c.hidden }, edit)) },
    { icon: 'remove', label: 'Delete', danger: true, onClick: () => setOpen('delete') },
  ];
  const gone = () => go('#/budget', { replace: true });
  const sheet = (
    <>
      {open === 'move' && <MoveSheet month={month} coverId={c.balance < 0 ? c.id : undefined} fromId={c.balance > 0 ? c.id : READY} toId={c.balance > 0 ? undefined : c.id} onClose={close} />}
      {open === 'edit' && <CategorySheet category={c} onClose={close} onRemoved={gone} />}
      {open === 'delete' && <DeleteCategory category={c} onClose={close} onRemoved={gone} />}
    </>
  );
  return { items, sheet, open: setOpen };
}

/** On a computer the assigned amount is typed right in the table. */
function InlineAssign({ category: c, month }: { category: CategoryMonth; month: BudgetMonth }) {
  const save = useAssign(month);
  const [text, setText] = useState<string | null>(null);
  const [isWrong, setIsWrong] = useState(false);
  const { notify } = useStore();
  const commit = () => {
    if (text === null) return;
    const amount = textToSigned(text);
    setIsWrong(amount === null);
    if (amount === null) return notify({ text: `“${text}” is not an amount. ${c.name} still has ${inr(c.budgeted)} assigned.` });
    setText(null);
    void save(c, amount);
  };
  return (
    <input
      aria-label={`Assigned to ${c.name}`}
      inputMode="decimal"
      autoComplete="off"
      aria-invalid={isWrong || undefined}
      title={isWrong ? 'Type an amount, or a sum such as 500+120' : undefined}
      value={text ?? inr(c.budgeted)}
      onFocus={e => {
        if (!isWrong) setText(paiseToText(c.budgeted));
        selectAll(e.currentTarget);
      }}
      onChange={e => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        // Like a spreadsheet: Enter and the arrows go down the column.
        const by = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (by) {
          e.preventDefault();
          const all = [...document.querySelectorAll<HTMLInputElement>('.col-assign input')];
          const next = all[all.indexOf(e.currentTarget) + by];
          if (next) next.focus();
          else e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          e.stopPropagation();
          setIsWrong(false);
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
