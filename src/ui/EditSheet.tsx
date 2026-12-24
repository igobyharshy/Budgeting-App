import { useState } from 'react';

import type { Account, Log, LogDraft } from '../engine';
import { fieldsFromLog, problemsIn, toDraft } from './draft';
import type { Fields } from './draft';
import { EntryFields } from './EntryFields';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

const FIX: Record<string, string> = {
  amount: 'Enter an amount above zero.',
  item: 'Say what it was.',
  account: 'Pick an account.',
  toAccount: 'Pick two different accounts.',
};

type Props = {
  log: Log;
  accounts: Account[];
  categories: string[];
  onSave: (draft: LogDraft) => void;
  onDelete: () => void;
  onClose: () => void;
};

export function EditSheet({ log, accounts, categories, onSave, onDelete, onClose }: Props) {
  const [fields, setFields] = useState<Fields>(() => fieldsFromLog(log));
  const [problem] = problemsIn(fields);
  return (
    <Sheet title="Edit entry" onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!problem) onSave(toDraft(fields));
        }}
      >
        <EntryFields fields={fields} onChange={patch => setFields({ ...fields, ...patch })} accounts={accounts} categories={categories} />
        {fields.type !== 'transfer' && (
          <label className="text-field edit-payee">
            <span>{fields.type === 'expense' ? 'Paid to' : 'From'}</span>
            <input value={fields.payee ?? ''} placeholder="Shop or person" onChange={e => setFields({ ...fields, payee: e.target.value || null })} />
          </label>
        )}
        <p className="form-error" role="status">{problem ? FIX[problem] : ''}</p>
        <div className="sheet-actions">
          <button type="button" className="button text danger" onClick={onDelete}><Icon name="remove" />Delete</button>
          <button type="submit" className="button filled" aria-disabled={Boolean(problem)}>Save changes</button>
        </div>
      </form>
    </Sheet>
  );
}
