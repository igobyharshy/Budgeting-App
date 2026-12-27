import { useRef, useState } from 'react';

import { allCategories } from '../budget/plan';
import * as engine from '../engine';
import type { Bill, BillDraft, Repeat } from '../engine';
import { useAutoSave } from './autosave';
import { dateKey, dueLabel, inr, paiseToText, textToPaise } from './format';
import { Icon } from './Icon';
import { CategoryOptions, Choice, Confirm, MoneyField, SelectField, SwitchRow, TextField } from './parts';
import { Sheet } from './Sheet';
import { useMonth, useStore } from './store';

export const REPEATS: Record<Repeat, string> = {
  once: 'Once',
  weekly: 'Every week',
  fortnightly: 'Every two weeks',
  monthly: 'Every month',
  quarterly: 'Every three months',
  yearly: 'Every year',
};

const nowTime = () => new Date().toTimeString().slice(0, 5);

/** Adds a bill or regular income, or edits one. */
export const BillSheet = ({ bill, onClose }: { bill?: Bill; onClose: () => void }) => (
  <Sheet title={bill ? `Edit ${bill.name}` : 'Add a bill'} onClose={onClose}>
    <BillForm bill={bill} onClose={onClose} />
  </Sheet>
);

/** `isPane` is the one beside the list on a computer, which keeps itself when a field is left. */
export function BillForm({ bill, onClose, isPane }: { bill?: Bill; onClose: () => void; isPane?: boolean }) {
  const { accounts, bills, groups, today, change, categoryById, notify } = useStore();
  const month = useMonth(today.slice(0, 7));
  const open = accounts.filter(a => !a.closed || a.id === bill?.accountId);
  const [name, setName] = useState(bill?.name ?? '');
  const [kind, setKind] = useState<'bill' | 'income'>(bill?.isIncome ? 'income' : 'bill');
  const [amountText, setAmountText] = useState(bill ? paiseToText(bill.amount) : '');
  const [varies, setVaries] = useState(bill?.varies ?? false);
  const [repeat, setRepeat] = useState<Repeat>(bill?.repeat ?? 'monthly');
  const [date, setDate] = useState(bill?.nextDate ?? today);
  const [accountId, setAccountId] = useState(bill?.accountId ?? (open.find(a => a.type === 'bank') ?? open[0])?.id ?? '');
  const [category, setCategory] = useState(bill?.category ?? '');
  const [auto, setAuto] = useState(bill?.auto ?? false);
  const [setsAside, setSetsAside] = useState<boolean | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const isIncome = kind === 'income';
  const amount = textToPaise(amountText);
  const isOff = accounts.find(a => a.id === accountId)?.offBudget ?? false;
  const wantsCategory = !isIncome && !isOff;
  const isTaken = bills.some(b => b.id !== bill?.id && b.name.toLowerCase() === name.trim().toLowerCase());
  const target = month && category ? allCategories(month).find(c => c.id === category)?.target : undefined;
  // A category with its own target keeps it, unless the user says otherwise.
  const followsBills = target?.kind === 'bills';
  const aside = setsAside ?? (followsBills || (target === null && !bill));
  const isReady = Boolean(name.trim() && !isTaken && amount && accountId && date);

  const draft: BillDraft = {
    name: name.trim(), isIncome, amount: amount ?? 0, varies, repeat, date, accountId, auto,
    category: wantsCategory && category ? category : null,
  };
  // An edit is made to the bill as it was last kept, not as it was when the form opened.
  const kept = useRef(bill);
  const save = (text: string, undo?: () => Promise<unknown>) =>
    void change(text, async () => {
      const id = bill?.id ?? (await engine.addBill(draft));
      if (kept.current) await engine.editBill(kept.current, draft);
      if (kept.current) kept.current = { ...kept.current, ...draft, nextDate: draft.date };
      if (draft.category && target !== undefined) {
        const thisMonth = today.slice(0, 7);
        if (aside && !followsBills) await engine.setTarget(draft.category, { kind: 'bills', billIds: [id] }, thisMonth);
        else if (!aside && followsBills) await engine.setTarget(draft.category, null, thisMonth);
        await engine.refreshBillTargets();
      }
      if (auto) await engine.runDueBills();
    }, undo);
  const { flush, drop } = useAutoSave({
    value: { draft, setsAside },
    problem: !name.trim() ? 'It needs a name.' : isTaken ? 'You already have one with this name.' : !amount ? 'It needs an amount above zero.' : null,
    onProblem: why => bill && notify({ text: `${bill.name} stays as it was. ${why}` }),
    save: (next, old) => {
      if (!bill) return;
      const before = { ...bill, ...old.draft, nextDate: old.draft.date };
      // What a target was is not known here, and a payment that logged itself is real.
      const canUndo = next.setsAside === old.setsAside && !next.draft.auto;
      save(`Changed ${next.draft.name}.`, canUndo ? async () => {
        await engine.editBill({ ...before, ...next.draft, nextDate: next.draft.date }, old.draft);
        await engine.refreshBillTargets();
        kept.current = before;
      } : undefined);
    },
  });

  const confirm = isRemoving && bill && (
      <DeleteBill bill={bill} onClose={() => setIsRemoving(false)} onRemoved={() => { drop(); onClose(); }} />
  );
  return (
    <>
      <form
        onBlur={isPane ? flush : undefined}
        onSubmit={e => {
          e.preventDefault();
          if (isPane) return flush();
          if (!isReady) return;
          onClose();
          if (!bill) save(`Added ${draft.name}.`);
        }}
      >
        <Choice label="Kind" value={kind} options={[{ value: 'bill', label: 'I pay' }, { value: 'income', label: 'I get paid' }]} onChange={setKind} />
        <TextField label="Name" value={name} onChange={e => setName(e.target.value)} autoFocus={!bill} autoCapitalize="sentences" placeholder={isIncome ? 'Salary' : 'Electricity'} error={isTaken ? 'You already have one with this name.' : null} />
        <MoneyField label={varies ? 'Usual amount' : 'Amount'} value={amountText} onChange={e => setAmountText(e.target.value)} error={amountText && !amount ? 'Enter an amount above zero.' : null} />
        <SwitchRow label="The amount changes" detail="You type the real amount when you pay" checked={varies} onChange={on => { setVaries(on); if (on) setAuto(false); }} />
        <div className="field-pair">
          <SelectField label="Repeats" value={repeat} onChange={v => setRepeat(v as Repeat)}>
            {Object.entries(REPEATS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <TextField label={repeat === 'once' ? 'Date' : 'Next date'} type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} hint={date < today ? 'It will show as late until you log it' : undefined} />
        </div>
        {engine.repeatsOnLastDay(repeat, date) && <p className="field-note">Not every month is that long, so this repeats on the last day of the month.</p>}
        <SelectField label={isIncome ? 'Into' : 'From'} value={accountId} onChange={setAccountId}>
          {open.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </SelectField>
        {wantsCategory && (
          <>
            <SelectField label="Category" value={category} onChange={setCategory}>
              <option value="">Decide when I pay</option>
              {bill?.category && categoryById.get(bill.category)?.hidden && <option value={bill.category}>{categoryById.get(bill.category)!.name}</option>}
              <CategoryOptions groups={groups} />
            </SelectField>
            {category && target?.kind !== 'other' && (
              <SwitchRow
                label="Set money aside for it"
                detail={target && !followsBills ? `${categoryById.get(category)?.name} has its own target. Turning this on replaces it.` : 'The category’s target follows its bills, a share every month'}
                checked={aside}
                onChange={setSetsAside}
              />
            )}
          </>
        )}
        {!varies && <SwitchRow label="Log it by itself" detail="On the day, without asking. Good for payments that leave your account on their own." checked={auto} onChange={setAuto} />}
        <div className="sheet-actions">
          {bill ? <button type="button" className="button text danger" onClick={() => setIsRemoving(true)}><Icon name="remove" />Delete</button> : <span />}
          {bill ? <button type="submit" hidden /> : <button type="submit" className="button filled" aria-disabled={!isReady}>{isIncome ? 'Add income' : 'Add bill'}</button>}
        </div>
      </form>
      {confirm}
    </>
  );
}

export function DeleteBill({ bill, onClose, onRemoved }: { bill: Bill; onClose: () => void; onRemoved?: () => void }) {
  const { change } = useStore();
  return (
    <Confirm title={`Delete ${bill.name}?`} action="Delete" onClose={onClose} onConfirm={() => { onClose(); onRemoved?.(); void change(`Deleted ${bill.name}.`, () => engine.removeBill(bill.id)); }}>
      <p>What you already logged for it stays. This can’t be undone.</p>
    </Confirm>
  );
}

/** Logs a payment for a bill, or skips it this time. */
export const PaySheet = ({ bill, onClose, onEdit }: { bill: Bill; onClose: () => void; onEdit?: () => void }) => (
  <Sheet title={bill.name} onClose={onClose}>
    <PayForm bill={bill} onClose={onClose} onEdit={onEdit} />
  </Sheet>
);

export function PayForm({ bill, onClose, onEdit }: { bill: Bill; onClose: () => void; onEdit?: () => void }) {
  const { accounts, today, change, run, notify } = useStore();
  const [amountText, setAmountText] = useState(paiseToText(bill.amount));
  const [accountId, setAccountId] = useState(bill.accountId);
  // A bill paid late was usually paid today, and one paid early too.
  const [date, setDate] = useState(today);
  const amount = textToPaise(amountText);
  const word = bill.isIncome ? 'received' : 'paid';

  return (
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!amount) return;
          onClose();
          void run(() => engine.payBill(bill, { amount, accountId, date, time: date === dateKey(new Date()) ? nowTime() : null })).then(done => {
            if (done) notify({ text: `${bill.name}, ${inr(amount)}, logged as ${word}.`, undo: () => run(() => engine.unskipBill(bill, done.value)) });
          });
        }}
      >
        <p className="sheet-text">{dueLabel(bill.nextDate, today)}. {bill.repeat !== 'once' && `${REPEATS[bill.repeat]}.`}</p>
        <MoneyField label="Amount" value={amountText} autoFocus={bill.varies} onChange={e => setAmountText(e.target.value)} error={amount ? null : 'Enter an amount above zero.'} />
        <div className="field-pair">
          <SelectField label={bill.isIncome ? 'Into' : 'From'} value={accountId} onChange={setAccountId}>
            {accounts.filter(a => !a.closed || a.id === accountId).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </SelectField>
          <TextField label="On" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} />
        </div>
        <div className="sheet-actions">
          <span className="button-row">
            <button type="button" className="button text" onClick={() => { onClose(); void change(bill.repeat === 'once' ? `${bill.name} is finished.` : `Skipped ${bill.name} this time.`, () => engine.skipBill(bill), () => engine.unskipBill(bill)); }}>Skip</button>
            {onEdit && <button type="button" className="button text" onClick={onEdit}>Edit</button>}
          </span>
          <button type="submit" className="button filled" aria-disabled={!amount}>{bill.isIncome ? 'Log as received' : 'Log as paid'}</button>
        </div>
      </form>
  );
}
