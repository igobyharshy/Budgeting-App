import { useState } from 'react';

import * as engine from '../engine';
import type { Account } from '../engine';
import { guessMeta } from '../engine/meta';
import type { AccountType } from '../parser/types';
import { useAutoSave } from './autosave';
import { useIsPC } from './device';
import { dateKey, inr, textToSigned } from './format';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Confirm, MoneyField, SelectField, TextField } from './parts';
import { go } from './router';
import { Sheet } from './Sheet';
import { useStore } from './store';

export const ACCOUNT_KINDS: Record<AccountType, { label: string; icon: IconName }> = {
  bank: { label: 'Bank account', icon: 'bank' },
  credit: { label: 'Credit card', icon: 'card' },
  cash: { label: 'Cash', icon: 'cash' },
  wallet: { label: 'Wallet or prepaid', icon: 'account' },
  investment: { label: 'Investment', icon: 'trend' },
  loan: { label: 'Loan', icon: 'loan' },
};
const NICKNAMES: Record<AccountType, string> = { bank: 'salary account', credit: 'my card', cash: 'wallet', wallet: 'paytm', investment: 'sip', loan: 'home loan' };
export const isDebt = (type: AccountType) => type === 'credit' || type === 'loan';

/** Cards and loans are asked for as what is owed, so nobody types a minus. */
export const signFor = (type: AccountType, amount: number) => (isDebt(type) ? -amount : amount);

const EFFECT: Record<AccountType, string> = {
  bank: 'This is ready to assign to your categories.',
  cash: 'This is ready to assign to your categories.',
  wallet: 'This is ready to assign to your categories.',
  credit: 'What you owe comes out of Ready to assign, so the money to pay it is spoken for.',
  investment: 'Counts in your net worth. It stays out of the budget.',
  loan: 'Counts in your net worth. It stays out of the budget.',
};

export function AccountSheet({ onClose }: { onClose: () => void }) {
  const { accounts, change } = useStore();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<AccountType | null>(null);
  const [text, setText] = useState('');
  const guess = guessMeta(name);
  const type = picked ?? guess.type;
  const amount = textToSigned(text);
  const isTaken = accounts.some(a => a.name.toLowerCase() === name.trim().toLowerCase());
  const isReady = Boolean(name.trim() && !isTaken && amount !== null);
  return (
    <Sheet title="Add an account" onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!isReady) return;
          onClose();
          void change(`Added ${name.trim()}.`, () => engine.addAccount({ name, type, bank: guess.bank, balance: signFor(type, amount!) }));
        }}
      >
        <TextField label="Name" value={name} onChange={e => setName(e.target.value)} autoFocus autoCapitalize="words" placeholder="HDFC Savings" error={isTaken ? 'You already have one with this name.' : null} />
        <SelectField label="Kind" value={type} onChange={v => setPicked(v as AccountType)}>
          {Object.entries(ACCOUNT_KINDS).map(([value, k]) => <option key={value} value={value}>{k.label}</option>)}
        </SelectField>
        <MoneyField label={isDebt(type) ? 'What you owe today' : 'What is in it today'} value={text} onChange={e => setText(e.target.value)} error={amount === null ? 'Enter an amount.' : null} hint={EFFECT[type]} />
        <div className="sheet-actions">
          <span />
          <button type="submit" className="button filled" aria-disabled={!isReady}>Add account</button>
        </div>
      </form>
    </Sheet>
  );
}

/** Makes the app agree with the bank. */
export function ReconcileSheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const { change, today } = useStore();
  const owes = isDebt(account.type);
  const [text, setText] = useState('');
  const amount = textToSigned(text);
  const real = text.trim() && amount !== null ? signFor(account.type, amount) : null;
  const difference = real === null ? null : real - account.balance;
  return (
    <Sheet title="Check the balance" onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (real === null) return;
          onClose();
          if (difference === 0) return void change(`${account.name} matches.`, async () => undefined);
          let made: string | null = null;
          void change(
            `${account.name} now matches.`,
            async () => { made = await engine.adjustBalance(account.id, real, today, dateKey(new Date()) === today ? new Date().toTimeString().slice(0, 5) : '00:00'); },
            async () => { if (made) await engine.removeLogs([made]); },
          );
        }}
      >
        <p className="sheet-text">{owes ? `Here you owe ${inr(-account.balance)}.` : `Here it says ${inr(account.balance)}.`} What does {account.type === 'cash' ? 'your wallet' : 'your bank'} say?</p>
        <MoneyField label={owes ? 'You owe' : 'Real balance'} value={text} onChange={e => setText(e.target.value)} autoFocus error={amount === null ? 'Enter an amount.' : null} />
        <p className="sheet-text" role="status">
          {difference === null ? '' : difference === 0 ? 'They match.' : `${inr(Math.abs(difference))} ${(difference > 0) === owes ? 'less' : 'more'} than here. Look for a missed entry first. Adjusting adds one entry${account.offBudget ? '.' : ` and ${difference > 0 ? 'adds it to' : 'takes it from'} Ready to assign.`}`}
        </p>
        <div className="sheet-actions">
          <span />
          <button type="submit" className="button filled" aria-disabled={real === null}>{difference === 0 || difference === null || amount === null ? 'Done' : `Set to ${inr(amount)}`}</button>
        </div>
      </form>
    </Sheet>
  );
}

/** Name, nicknames and closing. */
export function EditAccountSheet({ account, onClose, onGone, onCheck }: { account: Account; onClose: () => void; onGone: () => void; onCheck: () => void }) {
  const { accounts, bills, change, logs, notify } = useStore();
  const isPC = useIsPC();
  const [name, setName] = useState(account.name);
  const [aliases, setAliases] = useState(account.aliases);
  const [phrase, setPhrase] = useState('');
  const [isClosing, setIsClosing] = useState(false);
  const isTaken = accounts.some(a => a.id !== account.id && a.name.toLowerCase() === name.trim().toLowerCase());
  const usedBy = bills.filter(b => !b.done && b.accountId === account.id);
  const isEmpty = !logs.some(l => l.accountId === account.id || l.toAccountId === account.id);

  const add = () => {
    const next = phrase.trim().toLowerCase();
    if (next) setAliases([...new Set([...aliases, next])]);
    setPhrase('');
  };

  const words = phrase.trim() ? [...new Set([...aliases, phrase.trim().toLowerCase()])] : aliases;
  const { drop } = useAutoSave({
    value: { name: name.trim(), words },
    problem: !name.trim() ? 'It needs a name.' : isTaken ? 'You already have one with this name.' : null,
    onProblem: why => notify({ text: `${account.name} stays as it was. ${why}` }),
    save: (next, old) => {
      const taken = accounts.filter(a => a.id !== account.id && a.aliases.some(x => next.words.includes(x)));
      void change(
        `Changed ${next.name}.`,
        async () => {
          for (const other of taken) await engine.setAliases(other, other.aliases.filter(x => !next.words.includes(x)));
          await engine.setAliases(account, next.words);
          if (next.name !== old.name) await engine.renameAccount(account.id, next.name);
        },
        async () => {
          for (const other of taken) await engine.setAliases(other, other.aliases);
          await engine.setAliases(account, old.words);
          if (next.name !== old.name) await engine.renameAccount(account.id, old.name);
        },
      );
    },
  });

  if (isClosing) {
    const isBlocked = (!isEmpty && account.balance !== 0) || usedBy.length > 0;
    if (isBlocked) {
      return (
        <Sheet title={`${account.name} can’t close yet`} onClose={() => setIsClosing(false)}>
          <p className="sheet-text">
            {!isEmpty && account.balance !== 0
              ? `${account.balance > 0 ? `${account.name} still has ${inr(account.balance)}. Move it to another account` : `You still owe ${inr(-account.balance)} on ${account.name}. Pay it off`}, or check the balance and set it to zero.`
              : `${usedBy.map(b => b.name).join(' and ')} ${usedBy.length > 1 ? 'use' : 'uses'} this account. Change that first.`}
          </p>
          <div className="sheet-actions">
            <span />
            {!isEmpty && account.balance !== 0
              ? <button type="button" className="button filled" onClick={onCheck}>Check the balance</button>
              : <button type="button" className="button filled" onClick={() => { onClose(); go('#/bills'); }}>Open bills</button>}
          </div>
        </Sheet>
      );
    }
    return (
      <Confirm
        title={`${isEmpty ? 'Delete' : 'Close'} ${account.name}?`}
        action={isEmpty ? 'Delete' : 'Close account'}
        onClose={() => setIsClosing(false)}
        onConfirm={() => { drop(); onClose(); onGone(); void change(`${isEmpty ? 'Deleted' : 'Closed'} ${account.name}.`, () => (isEmpty ? engine.deleteAccount(account.id) : engine.closeAccount(account.id)), isEmpty ? undefined : () => engine.reopenAccount(account.id)); }}
      >
        <p>{isEmpty ? `Nothing was logged here, so it goes away completely${account.balance !== 0 && !account.offBudget ? `, and ${inr(Math.abs(account.balance))} ${account.balance > 0 ? 'leaves' : 'returns to'} Ready to assign` : ''}.` : 'Its entries stay in your history. You can open it again later.'}</p>
      </Confirm>
    );
  }
  return (
    <Sheet title={isPC ? `Nicknames for ${account.name}` : 'Edit account'} onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (name.trim() && !isTaken) onClose();
        }}
      >
        {/* On a computer the name is changed where it stands. */}
        {!isPC && <TextField label="Name" value={name} onChange={e => setName(e.target.value)} error={isTaken ? 'You already have one with this name.' : null} />}
        <fieldset className="nicknames">
          <legend className={isPC ? 'sr-only' : undefined}>Other names you type for it</legend>
          {aliases.map(a => (
            <button key={a} type="button" className="nickname" aria-label={`Forget “${a}”`} onClick={() => setAliases(aliases.filter(x => x !== a))}>{a}<Icon name="close" /></button>
          ))}
          <span className="nickname-add">
            <input aria-label="New nickname" placeholder={NICKNAMES[account.type]} value={phrase} onChange={e => setPhrase(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && phrase.trim()) { e.preventDefault(); add(); } }} />
            <button type="button" className="icon-button" aria-label="Add nickname" onClick={add}><Icon name="add" /></button>
          </span>
        </fieldset>
        <p className="field-note nickname-note">Use any of these when you log, and it knows which account you mean.</p>
        <div className="sheet-actions">
          <button type="button" className="button text danger" onClick={() => setIsClosing(true)}>{isEmpty ? 'Delete' : 'Close account'}</button>
          <button type="submit" hidden />
        </div>
      </form>
    </Sheet>
  );
}

export const accountBalance = (a: Account) => (isDebt(a.type) && a.balance < 0 ? `${inr(-a.balance)} owed` : inr(a.balance));
