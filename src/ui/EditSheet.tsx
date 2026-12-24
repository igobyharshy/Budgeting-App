import { useState } from 'react';

import * as engine from '../engine';
import type { Log } from '../engine';
import { fieldsFromLog, problemsIn, toDraft } from './draft';
import type { Fields } from './draft';
import { EntryFields } from './EntryFields';
import { dayLabel, inr } from './format';
import { Icon } from './Icon';
import { TextField } from './parts';
import { Sheet } from './Sheet';
import { useStore } from './store';

const FIX: Record<string, string> = {
  amount: 'Enter an amount above zero.',
  item: 'Say what it was.',
  account: 'Pick an account.',
  toAccount: 'Pick two different accounts.',
};

type Props = { log: Log; onClose: () => void; onSaved?: (id: string) => void };

export function EditSheet({ log, onClose, onSaved }: Props) {
  const { accounts, change, notify, run } = useStore();
  const [fields, setFields] = useState<Fields>(() => fieldsFromLog(log));
  const [problem] = problemsIn(fields);

  const save = async () => {
    if (problem) return;
    onClose();
    const done = await run(() => engine.replaceLog(log.id, toDraft(fields, accounts)));
    if (!done) return;
    onSaved?.(done.value);
    notify({ text: 'Changes saved.', undo: () => run(() => engine.replaceLog(done.value, log)) });
  };
  const remove = () => {
    onClose();
    void change(`Deleted ${log.item || 'entry'}.`, () => engine.removeLogs([log.id]), log.isAdjustment ? undefined : () => engine.saveLogs([log]));
  };

  if (log.isAdjustment) {
    return (
      <Sheet title={log.item} onClose={onClose}>
        <p className="sheet-text">
          You matched this account to its real balance on {dayLabel(log.date)}, which {log.type === 'income' ? 'added' : 'took away'} {inr(log.amount)}. Deleting this undoes it.
        </p>
        <div className="sheet-actions">
          <button type="button" className="button text danger" onClick={remove}><Icon name="remove" />Delete</button>
          <button type="button" className="button filled" onClick={onClose}>Keep it</button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Edit entry" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); void save(); }}>
        <EntryFields fields={fields} onChange={patch => setFields({ ...fields, ...patch })} />
        {fields.type !== 'transfer' && (
          <TextField
            label={fields.type === 'expense' ? 'Paid to' : 'From'}
            value={fields.payee ?? ''}
            placeholder="Shop or person"
            onChange={e => setFields({ ...fields, payee: e.target.value || null })}
          />
        )}
        <p className="form-error" role="status">{problem ? FIX[problem] : ''}</p>
        <div className="sheet-actions">
          <button type="button" className="button text danger" onClick={remove}><Icon name="remove" />Delete</button>
          <button type="submit" className="button filled" aria-disabled={Boolean(problem)}>Save changes</button>
        </div>
      </form>
    </Sheet>
  );
}
