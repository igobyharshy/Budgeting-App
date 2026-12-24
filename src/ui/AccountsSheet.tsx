import { useState } from 'react';

import type { Account, NewAccountInput } from '../engine';
import { guessMeta } from '../engine/meta';
import type { AccountType } from '../parser/types';
import { inr } from './format';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

const TYPES: Record<AccountType, string> = { bank: 'Bank account', credit: 'Credit card', wallet: 'Wallet', cash: 'Cash' };

type Props = {
  accounts: Account[];
  usedIds: ReadonlySet<string>;
  onAdd: (account: NewAccountInput) => Promise<unknown>;
  onRemove: (account: Account) => void;
  onAliases: (account: Account, aliases: string[]) => void;
  onExport: () => void;
  onRestore: (file: File) => void;
  onClose: () => void;
};

export function AccountsSheet({ accounts, usedIds, onAdd, onRemove, onAliases, onExport, onRestore, onClose }: Props) {
  const [name, setName] = useState('');
  const [chosenType, setChosenType] = useState<AccountType | null>(null);
  const guess = guessMeta(name);
  const type = chosenType ?? guess.type;
  const isTaken = accounts.some(a => a.name.toLowerCase() === name.trim().toLowerCase());

  return (
    <Sheet title="Accounts" onClose={onClose}>
      <ul className="accounts">
        {accounts.map(a => (
          <li key={a.id}>
            <div className="account-main">
              <span className="account-name">{a.name}</span>
              <span className="account-balance">{inr(a.balance)}</span>
              {!usedIds.has(a.id) && a.type !== 'cash' && (
                <button type="button" className="icon-button" aria-label={`Remove ${a.name}`} onClick={() => onRemove(a)}><Icon name="remove" /></button>
              )}
            </div>
            <Nicknames account={a} onChange={aliases => onAliases(a, aliases)} />
          </li>
        ))}
      </ul>
      <p className="hint">Balances count only what you’ve logged here.</p>

      <form
        className="add-account"
        onSubmit={e => {
          e.preventDefault();
          if (!name.trim() || isTaken) return;
          void onAdd({ name: name.trim(), type, bank: guess.bank }).then(() => {
            setName('');
            setChosenType(null);
          });
        }}
      >
        <h3>Add an account</h3>
        <label className="text-field">
          <span>Name</span>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="SBI Credit Card" autoCapitalize="words" />
        </label>
        {isTaken && <p className="form-error" role="status">You already have an account with this name.</p>}
        <div className="add-row">
          <label className="text-field">
            <span>Kind</span>
            <select value={type} onChange={e => setChosenType(e.target.value as AccountType)}>
              {Object.entries(TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button type="submit" className="button tonal" aria-disabled={!name.trim() || isTaken}>Add</button>
        </div>
      </form>

      <footer className="sheet-footer">
        <button type="button" className="button text" onClick={onExport}><Icon name="download" />Download a backup</button>
        <label className="button text file">
          Restore a backup
          <input type="file" accept=".zip,application/zip" onChange={e => e.target.files?.[0] && onRestore(e.target.files[0])} />
        </label>
        <a className="button text" href="./licences.txt" target="_blank" rel="noreferrer">Licences</a>
      </footer>
    </Sheet>
  );
}

function Nicknames({ account, onChange }: { account: Account; onChange: (aliases: string[]) => void }) {
  const [text, setText] = useState<string | null>(null);
  const add = () => {
    const alias = text?.trim().toLowerCase();
    if (alias) onChange([...account.aliases, alias]);
    setText(null);
  };
  if (account.type === 'cash') return null;
  return (
    <div className="nicknames">
      {account.aliases.map(alias => (
        <button key={alias} type="button" className="nickname" aria-label={`Forget “${alias}”`} onClick={() => onChange(account.aliases.filter(x => x !== alias))}>
          “{alias}”<Icon name="close" />
        </button>
      ))}
      {text === null ? (
        <button type="button" className="nickname add" onClick={() => setText('')}><Icon name="add" />Nickname</button>
      ) : (
        <input
          autoFocus
          className="nickname-input"
          aria-label={`Nickname for ${account.name}`}
          placeholder="blue card"
          value={text}
          onChange={e => setText(e.target.value)}
          onBlur={add}
          onKeyDown={e => {
            if (e.key === 'Enter') add();
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setText(null);
            }
          }}
        />
      )}
    </div>
  );
}
