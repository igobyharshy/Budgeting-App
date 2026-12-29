import { useRef, useState } from 'react';

import * as engine from '../engine';
import type { Log } from '../engine';
import type { EntryType } from '../parser/types';
import { useAutoSave } from './autosave';
import { useIsPC } from './device';
import { fieldsFromLog, problemsIn, takesCategory, toDraft } from './draft';
import type { Fields } from './draft';
import { EntryFields } from './EntryFields';
import { dayLabel, inr, TYPE_LABEL } from './format';
import { Icon } from './Icon';
import { CategoryOptions, MoneyField, SelectField, TextField } from './parts';
import { Sheet } from './Sheet';
import { useStore } from './store';

const FIX: Record<string, string> = {
  amount: 'Enter an amount above zero.',
  item: 'Say what it was.',
  account: 'Pick an account.',
  toAccount: 'Pick two different accounts.',
};

type Props = { log: Log; onClose: () => void; /** The entry gets a new id each time it changes. */ onSaved?: (id: string) => void };

export function EditSheet({ log, onClose, onSaved }: Props) {
  return (
    <Sheet title={log.isAdjustment ? 'Balance adjustment' : 'Edit entry'} onClose={onClose}>
      <EntryEditor log={log} onClose={onClose} onSaved={onSaved} />
    </Sheet>
  );
}

/** Changes an entry. It keeps itself: when a field is left on a computer, and when the sheet closes on a phone. */
export function EntryEditor({ log, onClose, onSaved }: Props) {
  const { accounts, change, notify, run } = useStore();
  const isPC = useIsPC();
  const [fields, setFields] = useState<Fields>(() => fieldsFromLog(log));
  const [problem] = problemsIn(fields);
  const id = useRef(log.id);
  // Undo goes back to how it was opened, however many pauses there were in the typing.
  const opened = useRef(fields);
  // One change at a time, because each one needs the id the last one made.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const replace = async (draft: engine.LogDraft) => {
    const done = await run(() => engine.replaceLog(id.current, draft));
    if (!done) return false;
    id.current = done.value;
    onSaved?.(done.value);
    return true;
  };
  const { flush, drop } = useAutoSave({
    value: fields,
    problem: problem ? FIX[problem]! : null,
    onProblem: why => notify({ text: `${log.item || 'The entry'} stays as it was. ${why}` }),
    wait: isPC ? 700 : undefined,
    save: next => {
      const before = opened.current;
      queue.current = queue.current.then(async () => {
        if (await replace(toDraft(next, accounts))) {
          notify({ text: `Changed ${next.item || 'the transfer'}.`, undo: async () => { setFields(before); drop(); onClose(); await replace(toDraft(before, accounts)); } });
        }
      });
    },
  });
  const edit = (patch: Partial<Fields>) => setFields(old => ({ ...old, ...patch }));
  const remove = () => {
    drop();
    onClose();
    void queue.current.then(() => change(`Deleted ${log.item || 'entry'}.`, () => engine.removeLogs([id.current]), log.isAdjustment ? undefined : () => engine.saveLogs([log])));
  };
  const deleteButton = <button type="button" className="button text danger" onClick={remove}><Icon name="remove" />Delete</button>;

  if (log.isAdjustment) {
    return (
      <>
        <p className="sheet-text">
          You matched this account to its real balance on {dayLabel(log.date)}, which {log.type === 'income' ? 'added' : 'took away'} {inr(log.amount)}. Deleting this undoes it.
        </p>
        <div className="sheet-actions">{deleteButton}</div>
      </>
    );
  }
  return (
    <form
      className="entry-editor"
      onBlur={isPC ? flush : undefined}
      onSubmit={e => {
        e.preventDefault();
        if (problem) return;
        flush();
        onClose();
      }}
    >
      {isPC ? <EntryForm fields={fields} onChange={edit} problem={problem} /> : (
        <>
          <EntryFields fields={fields} onChange={edit} />
          {fields.type !== 'transfer' && <PayeeField fields={fields} onChange={edit} />}
        </>
      )}
      {!isPC && <p className="form-error" role="status">{problem ? FIX[problem] : ''}</p>}
      <div className="sheet-actions">{deleteButton}</div>
      {/* Enter in a field needs a submit button to press. */}
      <button type="submit" hidden />
    </form>
  );
}

type FormProps = { fields: Fields; onChange: (change: Partial<Fields>) => void };

const PayeeField = ({ fields: f, onChange }: FormProps) => (
  <TextField label={f.type === 'expense' ? 'Paid to' : 'From'} value={f.payee ?? ''} placeholder="Shop or person" onChange={e => onChange({ payee: e.target.value || null })} />
);

/** The same fields as EntryFields, with a label in front of each, for a mouse. */
function EntryForm({ fields: f, onChange, problem }: FormProps & { problem?: string }) {
  const { accounts, groups, categoryById } = useStore();
  const wrong = (name: string) => (problem === name ? FIX[name]! : null);
  const isTransfer = f.type === 'transfer';
  const category = f.category ? categoryById.get(f.category) : undefined;
  const account = (key: 'accountId' | 'toAccountId', label: string, name: string) => (
    <SelectField label={label} name={name} hint={wrong(key === 'accountId' ? 'account' : 'toAccount') ?? undefined} value={f[key] ?? ''} onChange={value => onChange({ [key]: value })}>
      {!f[key] && <option value="" disabled>Choose an account</option>}
      {accounts.filter(a => !a.closed || a.id === f[key]).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
    </SelectField>
  );
  return (
    <>
      <TextField label={isTransfer ? 'Note' : 'What'} aria-label="Item" value={f.item} error={wrong('item')} onChange={e => onChange({ item: e.target.value })} />
      <MoneyField label="Amount" aria-label="Amount in rupees" value={f.amountText} error={wrong('amount')} onChange={e => onChange({ amountText: e.target.value })} />
      {takesCategory(f, accounts) && (
        <SelectField label="Category" value={category?.id ?? ''} onChange={value => onChange({ category: value || null })}>
          <option value="">No category yet</option>
          {category?.hidden && <option value={category.id}>{category.name}</option>}
          <CategoryOptions groups={groups} />
        </SelectField>
      )}
      {account('accountId', isTransfer ? 'From' : 'Account', isTransfer ? 'From account' : 'Account')}
      {isTransfer && account('toAccountId', 'To', 'To account')}
      <TextField label="Date" type="date" value={f.date} onChange={e => e.target.value && onChange({ date: e.target.value })} />
      <TextField label="Time" type="time" value={f.time ?? ''} onChange={e => e.target.value && onChange({ time: e.target.value })} />
      <SelectField label="Kind" value={f.type} onChange={value => onChange({ type: value as EntryType })}>
        {Object.entries(TYPE_LABEL).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </SelectField>
      {!isTransfer && <PayeeField fields={f} onChange={onChange} />}
    </>
  );
}
