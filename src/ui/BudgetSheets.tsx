import { useEffect, useRef, useState } from 'react';

import { addMonths, allCategories, move, planLikeLastMonth, planTargets, planUsualSpending, READY, sources, visibleCategories } from '../budget/plan';
import type { Plan } from '../budget/plan';
import * as engine from '../engine';
import type { BudgetMonth, Category, CategoryMonth, Group, Target } from '../engine';
import { guessLook, HUES } from '../engine/looks';
import { useAutoSave } from './autosave';
import { before } from './BudgetPage';
import { inr, inrRounded, monthLabel, paiseToText, textToPaise, textToSigned } from './format';
import { CATEGORY_ICON_NAMES, CATEGORY_ICONS, CategoryIcon, Icon } from './Icon';
import { Grip } from './Grip';
import { AmountInput, CategoryOptions, Choice, Confirm, MoneyField, SelectField, SwitchRow, TextField } from './parts';
import { go } from './router';
import { Sheet } from './Sheet';
import { useMonth, useStore } from './store';

/** Suggestions for the month: the targets, last month again, or what is usually spent. */
export function usePlans(month: BudgetMonth): { id: string; title: string; detail: string; plan: Plan | null }[] {
  const [past, setPast] = useState<BudgetMonth[]>([]);
  useEffect(() => {
    void Promise.all([1, 2, 3].map(n => engine.getMonth(addMonths(month.month, -n)).catch(() => null))).then(months => setPast(months.filter(m => m !== null)));
  }, [month.month]);
  const lastKey = addMonths(month.month, -1);
  const last = past.find(m => m.month === lastKey);
  return [
    { id: 'targets', title: 'Reach targets', detail: visibleCategories(month).some(c => c.needed) ? 'What each category asks for' : 'No category has a target yet', plan: planTargets(month) },
    { id: 'last', title: `Same as ${monthLabel(lastKey, lastKey)}`, detail: last?.budgeted ? 'What you assigned then' : 'Nothing was assigned then', plan: last ? planLikeLastMonth(month, last) : null },
    { id: 'usual', title: 'Usual spending', detail: past.some(m => m.spent) ? 'Up to the average of the last three months' : 'Needs a month of spending first', plan: planUsualSpending(month, past) },
  ];
}

/** Gives Ready to assign away in one go: by hand, or starting from a suggestion. */
export function AssignSheet({ month, onClose }: { month: BudgetMonth; onClose: () => void }) {
  const { change, notify } = useStore();
  const [used, setUsed] = useState<string | null>(null);
  // Only what the user or a suggestion touched. The rest stays as it is.
  const [texts, setTexts] = useState<Record<string, string>>({});
  const usable = usePlans(month).filter(p => p.plan && p.plan.total > 0);

  const amountFor = (c: CategoryMonth) => (c.id in texts ? textToSigned(texts[c.id]!) : c.budgeted);
  const changed = visibleCategories(month).filter(c => c.id in texts && amountFor(c) !== null && amountFor(c) !== c.budgeted);
  const isWrong = visibleCategories(month).some(c => amountFor(c) === null);
  const left = month.toBudget - changed.reduce((sum, c) => sum + amountFor(c)! - c.budgeted, 0);

  useAutoSave({
    value: texts,
    problem: isWrong ? 'One of the amounts was not a number.' : null,
    onProblem: why => notify({ text: `Nothing was assigned. ${why}` }),
    save: () => {
      if (!changed.length) return;
      void change(
        left > 0 ? `Assigned. ${inr(left)} left.` : left === 0 ? 'Every rupee has a job.' : `Assigned ${inr(-left)} more than you have.`,
        () => engine.assign(month.month, changed.map(c => ({ categoryId: c.id, amount: amountFor(c)! }))),
        () => engine.assign(month.month, changed.map(c => ({ categoryId: c.id, amount: c.budgeted }))),
      );
    },
  });

  return (
    <Sheet title="Assign your money" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onClose(); }}>
        <div className="assign-left" data-over={left < 0 || undefined}>
          <strong>{inr(Math.abs(left))}</strong> {left < 0 ? 'more than you have' : 'left to assign'}
        </div>
        {usable.length > 0 && (
          <div className="button-row assign-plans">
            {usable.map(p => (
              <button key={p.id} type="button" className="suggestion" aria-pressed={used === p.id} onClick={() => {
                setUsed(p.id);
                setTexts(Object.fromEntries(p.plan!.assignments.map(a => [a.categoryId, paiseToText(a.amount)])));
              }}>{used === p.id && <Icon name="check" />}{p.title}</button>
            ))}
          </div>
        )}
        {month.groups.filter(g => !g.hidden).map(g => ({ ...g, categories: g.categories.filter(c => !c.hidden) })).filter(g => g.categories.length).map(g => (
          <section key={g.id} className="assign-group">
            <h3>{g.name}</h3>
            <ul className="group">
              {g.categories.map(c => {
                const amount = amountFor(c);
                const short = Math.max(0, (c.needed ?? 0) - (amount ?? 0));
                const over = c.balance - c.budgeted + (amount ?? 0);
                return (
                  <li key={c.id}>
                    <label className="assign-row">
                      <CategoryIcon icon={c.icon} hue={c.hue} size="s" />
                      <span className="list-text">
                        <span>{c.name}</span>
                        {amount === null ? <small id={`wrong-${c.id}`} className="over">Not an amount</small> : over < 0 ? <small className="over">{inr(-over)} over</small> : short > 0 && <small>Needs {inrRounded(short)} more</small>}
                      </span>
                      <span className="money-box">
                        <span aria-hidden="true">₹</span>
                        <AmountInput
                          aria-label={`Assign to ${c.name}`} inputMode="decimal" autoComplete="off" enterKeyHint="next" placeholder="0"
                          aria-invalid={amount === null || undefined} aria-describedby={amount === null ? `wrong-${c.id}` : undefined}
                          value={c.id in texts ? texts[c.id]! : c.budgeted ? paiseToText(c.budgeted) : ''}
                          onChange={e => { setUsed(null); setTexts({ ...texts, [c.id]: e.target.value }); }}
                          onKeyDown={e => {
                            if (e.key !== 'Enter') return;
                            // Enter goes down the list, and closes at the end of it.
                            const all = [...e.currentTarget.form!.querySelectorAll<HTMLInputElement>('.assign-row input')];
                            const next = all[all.indexOf(e.currentTarget) + 1];
                            if (!next) return;
                            e.preventDefault();
                            next.focus();
                          }}
                        />
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <div className="sheet-actions sheet-actions-stay">
          <p className={isWrong ? 'hint over' : 'hint'} role="status">{isWrong ? 'One amount can’t be used' : 'Kept when you close this'}</p>
          <button type="submit" className="button filled">Done</button>
        </div>
      </form>
    </Sheet>
  );
}

export function HoldSheet({ month, onClose }: { month: BudgetMonth; onClose: () => void }) {
  const { change } = useStore();
  const available = month.toBudget + month.held;
  const [text, setText] = useState(paiseToText(month.held || Math.max(0, available)));
  const amount = textToSigned(text);
  const next = monthLabel(addMonths(month.month, 1), addMonths(month.month, 1));
  const error = amount === null && /\d{11}/.test(text) ? `You have ${inr(Math.max(available, 0))} to keep.` : amount === null || amount < 0 ? 'Enter an amount.' : amount > Math.max(available, 0) ? `You have ${inr(Math.max(available, 0))} to keep.` : null;
  return (
    <Sheet title={`Keep money for ${next}`} onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (error || amount === null) return;
          onClose();
          void change(
            amount ? `Kept ${inr(amount)} for ${next}.` : 'Nothing is kept back now.',
            () => engine.holdForNextMonth(month.month, amount),
            () => engine.holdForNextMonth(month.month, month.held),
          );
        }}
      >
        <p className="sheet-text">It leaves this month and is ready to assign when {next} starts. That way you live on money you already have.</p>
        <MoneyField label="Amount" value={text} onChange={e => setText(e.target.value)} error={error} autoFocus />
        <div className="sheet-actions">
          {month.held > 0 && amount !== 0 ? <button type="button" className="button text" onClick={() => setText('0')}>Set to zero</button> : <span />}
          <button type="submit" className="button filled" aria-disabled={error !== null}>{amount === 0 ? 'Keep nothing' : amount && !error ? `Keep ${inr(amount)}` : 'Keep'}</button>
        </div>
      </form>
    </Sheet>
  );
}

/** `coverId` is an overspent category, or `ready` when too much was assigned. */
export function MoveSheet({ month, coverId, fromId, toId, onClose }: { month: BudgetMonth; coverId?: string; fromId?: string; toId?: string; onClose: () => void }) {
  const { change, groups } = useStore();
  const all = allCategories(month);
  const isFix = coverId === READY;
  const covered = all.find(c => c.id === coverId);
  const gap = isFix ? -month.toBudget : covered ? -covered.balance : 0;
  const places = sources(month, coverId ?? '');
  const [from, setFrom] = useState(() => (coverId ? (places[0]?.id ?? '') : (fromId ?? READY)));
  const [to, setTo] = useState(coverId ?? toId ?? '');
  const holds = (id: string) => (id === READY ? month.toBudget : (all.find(c => c.id === id)?.balance ?? 0));
  const [text, setText] = useState(() => (gap ? paiseToText(Math.min(gap, Math.max(0, places[0]?.available ?? 0))) : ''));
  const amount = textToPaise(text);
  const nameOf = (id: string) => (id === READY ? 'Ready to assign' : (all.find(c => c.id === id)?.name ?? ''));
  const available = holds(from);
  const left = gap && amount ? gap - amount : 0;
  const error = text && !amount ? 'Enter an amount above zero.' : amount && amount > available ? `${nameOf(from)} has ${inr(Math.max(0, available))}.` : null;
  const isReady = Boolean(amount && !error && from && to && from !== to);

  const pickFrom = (id: string) => {
    setFrom(id);
    if (gap) setText(paiseToText(Math.min(gap, Math.max(0, holds(id)))));
  };
  const destination = (
    <>
      {from !== READY && <option value={READY}>Ready to assign</option>}
      <CategoryOptions groups={groups} except={from} />
    </>
  );
  const title = isFix ? 'Take money back' : covered ? `Cover ${covered.name}` : 'Move money';

  if (coverId && !places.length) {
    return (
      <Sheet title={title} onClose={onClose}>
        <p className="sheet-text">No category has money to spare. {isFix ? 'Lower what you assigned to a category' : 'It will come out of next month’s Ready to assign'}, or log income if some has come in.</p>
        <div className="sheet-actions"><span /><button type="button" className="button filled" onClick={() => { onClose(); go('#/'); }}>Log income</button></div>
      </Sheet>
    );
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!isReady) return;
          onClose();
          const next = move(month, from, to, amount!);
          const before = next.map(a => ({ categoryId: a.categoryId, amount: all.find(c => c.id === a.categoryId)!.budgeted }));
          void change(`Moved ${inr(amount!)} from ${nameOf(from)} to ${nameOf(to)}.`, () => engine.assign(month.month, next), () => engine.assign(month.month, before));
        }}
      >
        {gap > 0 && <p className="sheet-text">{isFix ? `You assigned ${inr(gap)} more than you have.` : `It is ${inr(gap)} over.`} Take it from:</p>}
        {coverId ? (
          <fieldset className="options options-scroll">
            <legend className="sr-only">Take it from</legend>
            {places.map(p => {
              const c = all.find(x => x.id === p.id);
              return (
                <label key={p.id} className="option">
                  <input type="radio" name="from" checked={p.id === from} onChange={() => pickFrom(p.id)} />
                  {c ? <CategoryIcon icon={c.icon} hue={c.hue} size="s" /> : <span className="tile tile-s tile-neutral"><Icon name="budget" /></span>}
                  <span className="list-text"><span>{p.name}</span></span>
                  <span>{inr(p.available)}</span>
                </label>
              );
            })}
          </fieldset>
        ) : (
          <>
            <SelectField label="From" value={from} onChange={pickFrom} hint={`${inr(available)} available`}>
              <option value={READY}>Ready to assign</option>
              <CategoryOptions groups={groups} />
            </SelectField>
            <SelectField label="To" value={to} onChange={setTo}>
              <option value="" disabled>Choose where it goes</option>
              {destination}
            </SelectField>
          </>
        )}
        <MoneyField label="Amount" value={text} onChange={e => setText(e.target.value)} error={error} hint={left > 0 ? `${inr(left)} will still be ${isFix ? 'missing' : 'over'}. You can cover it from another category next.` : undefined} />
        <div className="sheet-actions">
          <span />
          <button type="submit" className="button filled" aria-disabled={!isReady}>{coverId && !isFix ? 'Cover' : 'Move'}{amount && isReady ? ` ${inr(amount)}` : ''}</button>
        </div>
      </form>
    </Sheet>
  );
}

const KINDS = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'refill', label: 'Top up' },
  { value: 'by', label: 'By a date' },
] as const;
type Kind = (typeof KINDS)[number]['value'];
const EXPLAIN: Record<Kind, string> = {
  monthly: 'Adds the same amount every month. What you don’t spend builds up. Good for savings.',
  refill: 'Tops up to this amount every month, so leftovers count. Good for groceries and eating out.',
  by: 'Splits the amount over the months until then. Good for insurance, festivals and trips.',
};

export const TargetSheet = ({ category, month, onClose }: { category: CategoryMonth; month: BudgetMonth; onClose: () => void }) => (
  <Sheet title={`Target for ${category.name}`} onClose={onClose}>
    <TargetEditor category={category} month={month} onDone={onClose} />
  </Sheet>
);

/** A target counts as soon as it has an amount. In the pane on a computer it keeps itself when a field is left. */
export function TargetEditor({ category: c, month, onDone }: { category: CategoryMonth; month: BudgetMonth; onDone?: () => void }) {
  const { change, bills, today, notify } = useStore();
  const old = c.target;
  const [kind, setKind] = useState<Kind>(old && old.kind !== 'other' && old.kind !== 'bills' ? old.kind : 'refill');
  const [text, setText] = useState(old && 'amount' in old ? paiseToText(old.amount) : '');
  const [until, setUntil] = useState(old?.kind === 'by' ? old.month : addMonths(month.month, 5));
  const [yearly, setYearly] = useState(old?.kind === 'by' && old.yearly);
  const amount = textToPaise(text);
  const ownBills = bills.filter(b => b.category === c.id && !b.done && !b.isIncome);
  const isPast = kind === 'by' && until < month.month;
  const before = useRef(old);
  const save = (target: Target | null) => {
    const was = before.current;
    before.current = target;
    void change(
      target ? `Target set for ${c.name}.` : `${c.name} has no target now.`,
      () => engine.setTarget(c.id, target, month.month),
      was?.kind === 'other' ? undefined : () => engine.setTarget(c.id, was, month.month),
    );
  };
  const { flush, drop } = useAutoSave({
    value: { kind, text: amount ?? text, until: kind === 'by' ? until : '', yearly: kind === 'by' && yearly },
    problem: text && !amount ? 'The target needs an amount above zero.' : isPast ? 'The month has already gone.' : null,
    onProblem: why => notify({ text: `The target stays as it was. ${why}` }),
    // Without an amount only the kind was looked at.
    save: () => { if (amount) save(kind === 'by' ? { kind, amount, month: until, yearly } : { kind, amount }); },
  });
  const settle = (target: Target | null) => {
    drop();
    save(target);
    onDone?.();
  };
  return (
    <form
      className="target-editor"
      onBlur={onDone ? undefined : flush}
      onSubmit={e => {
        e.preventDefault();
        if (text && (!amount || isPast)) return;
        if (onDone) onDone();
        else flush();
      }}
    >
      {old?.kind === 'bills' && <p className="sheet-text">This follows the bills in {c.name}. Another target replaces that.</p>}
      {old?.kind === 'other' && <p className="sheet-text">This was set up in Actual and still works. A target from here replaces it.</p>}
      <Choice label="Kind of target" value={kind} options={[...KINDS]} onChange={setKind} />
      <p className="sheet-text target-words">{EXPLAIN[kind]}</p>
      <MoneyField label="Amount" aria-label="Target amount" value={text} onChange={e => setText(e.target.value)} autoFocus={Boolean(onDone) && !old} error={text && !amount ? 'Enter an amount above zero.' : null} />
      {kind === 'by' && (
        <>
          <TextField label="By" type="month" min={month.month} value={until} onChange={e => e.target.value && setUntil(e.target.value)} error={isPast ? 'Pick a month that is still to come.' : null}
            hint={amount && !isPast ? `About ${inr(Math.round(Math.max(0, amount - Math.max(0, c.balance - c.spent - c.budgeted)) / (monthsBetween(month.month, until) + 1) / 100) * 100)} a month from ${monthLabel(month.month, today)}` : undefined} />
          <SwitchRow label="Every year" checked={yearly} onChange={setYearly} />
        </>
      )}
      <div className="sheet-actions">
        {old ? <button type="button" className="button text danger" onMouseDown={e => e.preventDefault()} onClick={() => settle(null)}>Remove target</button>
          : ownBills.length ? <button type="button" className="button text" onMouseDown={e => e.preventDefault()} onClick={() => settle({ kind: 'bills', billIds: ownBills.map(b => b.id) })}>Follow its bills</button>
          : <span />}
        {onDone && <button type="submit" className="button filled" aria-disabled={!amount || isPast}>{amount && !isPast ? `Aim for ${inr(amount)}` : 'Enter an amount'}</button>}
      </div>
    </form>
  );
}

const monthsBetween = (from: string, to: string) => {
  const at = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
  return at(to) - at(from);
};

/** Says where its entries and money go, when there are any. */
export function DeleteCategory({ category, onClose, onRemoved }: { category: Category; onClose: () => void; onRemoved?: () => void }) {
  const { groups, change, bills } = useStore();
  const [isUsed, setIsUsed] = useState<boolean | null>(null);
  const [heir, setHeir] = useState('');
  const hasBills = bills.some(b => b.category === category.id && !b.done);
  useEffect(() => {
    void engine.categoryIsUsed(category.id).then(setIsUsed);
  }, [category.id]);
  if (isUsed === null) return null;
  return (
    <Confirm
      title={`Delete ${category.name}?`}
      action="Delete"
      isReady={!isUsed || Boolean(heir)}
      onClose={onClose}
      onConfirm={() => {
        onClose();
        onRemoved?.();
        void change(`Deleted ${category.name}.`, () => engine.removeCategory(category.id, heir || null));
      }}
    >
      {isUsed ? (
        <>
          <p>Its entries and its money have to go somewhere, so that your totals stay right.</p>
          <SelectField label="Move them to" value={heir} onChange={setHeir}>
            <option value="" disabled>Choose a category</option>
            <CategoryOptions groups={groups} except={category.id} />
          </SelectField>
        </>
      ) : <p>Nothing has been logged or assigned here.</p>}
      {hasBills && <p>Its bills will need a new category.</p>}
      <p>This can’t be undone. You can hide it instead and keep its history.</p>
    </Confirm>
  );
}

/** Adds a category, or edits one. */
export function CategorySheet({ category, groupId, onClose, onRemoved }: { category?: Category; groupId?: string; onClose: () => void; onRemoved?: () => void }) {
  const { groups, categories, change, today, notify } = useStore();
  const month = useMonth(today.slice(0, 7));
  const holds = month && category ? (allCategories(month).find(c => c.id === category.id)?.balance ?? 0) : 0;
  const [name, setName] = useState(category?.name ?? '');
  const [group, setGroup] = useState(category?.groupId ?? groupId ?? groups[0]?.id ?? '');
  const [look, setLook] = useState(category ? { icon: category.icon, hue: category.hue } : null);
  const [hidden, setHidden] = useState(category?.hidden ?? false);
  const [isRemoving, setIsRemoving] = useState(false);
  const shown = look ?? guessLook(name || 'x');
  const isTaken = categories.some(c => c.id !== category?.id && c.name.toLowerCase() === name.trim().toLowerCase());
  const { drop } = useAutoSave({
    value: { name: name.trim(), groupId: group, ...shown, hidden },
    problem: !name.trim() ? 'It needs a name.' : isTaken ? 'You already have one with this name.' : null,
    onProblem: why => category && notify({ text: `${category.name} stays as it was. ${why}` }),
    save: (edit, old) => {
      if (category) void change(`Changed ${edit.name}.`, () => engine.editCategory({ ...category, ...old }, edit), () => engine.editCategory({ ...category, ...edit }, old));
    },
  });

  if (isRemoving && category) return <DeleteCategory category={category} onClose={() => setIsRemoving(false)} onRemoved={() => { drop(); onClose(); onRemoved?.(); }} />;
  return (
    <Sheet title={category ? 'Edit category' : 'New category'} onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!name.trim() || isTaken) return;
          onClose();
          if (!category) void change(`Added ${name.trim()}.`, () => engine.addCategory(name.trim(), group, shown));
        }}
      >
        <TextField label="Name" value={name} onChange={e => setName(e.target.value)} autoFocus={!category} autoCapitalize="sentences" placeholder="Coffee" error={isTaken ? 'You already have one with this name.' : null} />
        <SelectField label="Group" value={group} onChange={setGroup}>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</SelectField>
        <fieldset className="swatches">
          <legend>Colour</legend>
          {HUES.map((hue, i) => (
            <label key={hue} style={{ '--swatch': `var(--category-${i})` } as React.CSSProperties}>
              <input type="radio" name="hue" aria-label={hue} checked={shown.hue === i} onChange={() => setLook({ ...shown, hue: i })} />
              <span>{shown.hue === i && <Icon name="check" />}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="icons">
          <legend>Icon</legend>
          {Object.keys(CATEGORY_ICONS).map(icon => (
            <label key={icon}>
              <input type="radio" name="icon" aria-label={CATEGORY_ICON_NAMES[icon as keyof typeof CATEGORY_ICONS]} checked={shown.icon === icon} onChange={() => setLook({ ...shown, icon })} />
              <CategoryIcon icon={icon} hue={shown.hue} />
            </label>
          ))}
        </fieldset>
        {category && <SwitchRow label="Hide this category" detail={hidden && holds !== 0 ? `It still has ${inr(holds)} in it. Move that first, or it is easy to forget.` : 'Keeps its history and leaves it out of lists and plans'} checked={hidden} onChange={setHidden} />}
        <div className="sheet-actions">
          {category ? (
            <button type="button" className="button text danger" onClick={() => setIsRemoving(true)}><Icon name="remove" />Delete</button>
          ) : <span />}
          {category ? <button type="submit" hidden /> : <button type="submit" className="button filled" aria-disabled={!name.trim() || isTaken}>Add category</button>}
        </div>
      </form>
    </Sheet>
  );
}

/** Orders, adds and edits groups and categories in one place. */
export function ArrangeSheet({ onClose }: { onClose: () => void }) {
  const { groups, run } = useStore();
  const [editing, setEditing] = useState<{ category?: Category; groupId?: string } | null>(null);
  const [renaming, setRenaming] = useState<Group | 'new' | null>(null);

  if (editing) return <CategorySheet {...editing} onClose={() => setEditing(null)} />;
  if (renaming) return <GroupSheet group={renaming === 'new' ? null : renaming} onClose={() => setRenaming(null)} />;
  return (
    <Sheet title="Categories" onClose={onClose}>
      <p className="sheet-text">Money is assigned from the top down, so put what matters most first.</p>
      {groups.map((g, gi) => {
        const ids = groups.map(x => x.id);
        const own = g.categories.map(c => c.id);
        return (
          <section key={g.id} className="arrange">
            <header>
              <h3>{g.name}{g.hidden && ', hidden'}</h3>
              <Arrows name={g.name} isFirst={gi === 0} isLast={gi === groups.length - 1} onMove={by => void run(() => engine.moveGroup(g.id, before(ids, gi, by)))} />
              <button type="button" className="icon-button" aria-label={`Edit group ${g.name}`} onClick={() => setRenaming(g)}><Icon name="edit" /></button>
            </header>
            <ul className="group">
              {g.categories.map((c, i) => (
                <li key={c.id} className="arrange-row">
                  <button type="button" className="list-row" onClick={() => setEditing({ category: c })} aria-label={`Edit ${c.name}`}>
                    <CategoryIcon icon={c.icon} hue={c.hue} size="s" /><span className="list-text"><span>{c.name}</span></span>{c.hidden && <Icon name="hidden" />}
                  </button>
                  <Grip name={c.name} ids={own} at={i} onMove={to => void run(() => engine.moveCategory(c.id, g.id, to))} />
                </li>
              ))}
              <li><button type="button" className="list-row add" onClick={() => setEditing({ groupId: g.id })}><Icon name="add" /><span className="list-text"><span>Add to {g.name}</span></span></button></li>
            </ul>
          </section>
        );
      })}
      <div className="sheet-actions">
        <button type="button" className="button text" onClick={() => setRenaming('new')}><Icon name="add" />New group</button>
        <button type="button" className="button filled" onClick={onClose}>Done</button>
      </div>
    </Sheet>
  );
}

export function GroupSheet({ group, onClose }: { group: Group | null; onClose: () => void }) {
  const { groups, change, notify } = useStore();
  const [name, setName] = useState(group?.name ?? '');
  const [hidden, setHidden] = useState(group?.hidden ?? false);
  const isTaken = groups.some(g => g.id !== group?.id && g.name.toLowerCase() === name.trim().toLowerCase());
  const { drop } = useAutoSave({
    value: { name: name.trim(), hidden },
    problem: !name.trim() ? 'It needs a name.' : isTaken ? 'You already have one with this name.' : null,
    onProblem: why => group && notify({ text: `${group.name} stays as it was. ${why}` }),
    save: (next, old) => {
      if (group) void change(`Changed ${next.name}.`, () => engine.editGroup(group.id, next.name, next.hidden), () => engine.editGroup(group.id, old.name, old.hidden));
    },
  });
  return (
    <Sheet title={group ? 'Edit group' : 'New group'} onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!name.trim() || isTaken) return;
          onClose();
          if (!group) void change(`Added ${name.trim()}.`, () => engine.addGroup(name.trim()));
        }}
      >
        <TextField label="Name" value={name} onChange={e => setName(e.target.value)} autoFocus={!group} autoCapitalize="sentences" placeholder="Family" error={isTaken ? 'You already have one with this name.' : null} />
        {group && <SwitchRow label="Hide this group" checked={hidden} onChange={setHidden} />}
        {group && group.categories.length > 0 && <p className="field-note">To delete this group, move or delete its categories first.</p>}
        <div className="sheet-actions">
          {group && !group.categories.length ? (
            <button type="button" className="button text danger" onClick={() => { drop(); onClose(); void change(`Deleted ${group.name}.`, () => engine.removeGroup(group.id)); }}><Icon name="remove" />Delete</button>
          ) : <span />}
          {group ? <button type="submit" hidden /> : <button type="submit" className="button filled" aria-disabled={!name.trim() || isTaken}>Add group</button>}
        </div>
      </form>
    </Sheet>
  );
}

function Arrows({ name, isFirst, isLast, onMove }: { name: string; isFirst: boolean; isLast: boolean; onMove: (by: -1 | 1) => void }) {
  return (
    <span className="arrows">
      <button type="button" className="icon-button" aria-label={`Move ${name} up`} disabled={isFirst} onClick={() => onMove(-1)}><Icon name="up" /></button>
      <button type="button" className="icon-button" aria-label={`Move ${name} down`} disabled={isLast} onClick={() => onMove(1)}><Icon name="down" /></button>
    </span>
  );
}
