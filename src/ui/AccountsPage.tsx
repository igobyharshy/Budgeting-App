import { useState } from 'react';

import * as engine from '../engine';
import type { Account, Log } from '../engine';
import { ACCOUNT_KINDS, accountBalance, EditAccountSheet, isDebt, ReconcileSheet } from './AccountSheets';
import { useIsPC } from './device';
import { EditSheet } from './EditSheet';
import { inr } from './format';
import { Icon } from './Icon';
import { Ledger } from './Ledger';
import { useMenu } from './Menu';
import { NameField, SettingsButton, TopBar } from './parts';
import { go, goUp, href, link } from './router';
import { useStore } from './store';

export function AccountsPage({ accountId, onAdd }: { accountId?: string; onAdd: () => void }) {
  const { accounts, accountById } = useStore();
  const isPC = useIsPC();
  const open = accounts.filter(a => !a.closed);
  // A computer always has room for one, so there is no empty half.
  const sections = [
    { title: 'Cash and bank', accounts: open.filter(a => !a.offBudget && a.type !== 'credit') },
    { title: 'Credit cards', accounts: open.filter(a => !a.offBudget && a.type === 'credit') },
    { title: 'Outside the budget', accounts: open.filter(a => a.offBudget) },
    { title: 'Closed', accounts: accounts.filter(a => a.closed) },
  ].filter(s => s.accounts.length);
  const chosen = (accountId ? accountById.get(accountId) : undefined) ?? (isPC ? sections[0]?.accounts[0] : undefined);
  // An account that went under zero is not a debt, only less than nothing.
  const owes = open.filter(a => isDebt(a.type) && a.balance < 0).reduce((s, a) => s - a.balance, 0);
  const has = open.reduce((s, a) => s + a.balance, owes);

  if (!isPC && chosen) return <main className="work-page"><AccountPane key={chosen.id} account={chosen} /></main>;
  return (
    <main className="work-page accounts-page">
      <TopBar title="Accounts">
        {isPC ? <button type="button" className="button tonal" onClick={onAdd}><Icon name="add" />Add an account</button> : (
          <div className="top-bar-actions">
            <button type="button" className="icon-button" aria-label="Add an account" onClick={onAdd}><Icon name="add" /></button>
            <SettingsButton />
          </div>
        )}
      </TopBar>
      <div className="work work-list">
        <div className="page rows">
          <section className="hero" aria-label="Net worth">
            <p className="hero-label">Net worth</p>
            <p className="hero-amount">{inr(has - owes)}</p>
            {owes > 0 && <p className="hero-note">{inr(has)} you have, {inr(owes)} you owe</p>}
          </section>
          {sections.map(s => (
            <section key={s.title} className="list-section">
              <h2><span>{s.title}</span>{s.title !== 'Closed' && s.accounts.length > 1 && <span>{inr(s.accounts.reduce((t, a) => t + a.balance, 0))}</span>}</h2>
              <ul className="group">
                {s.accounts.map(a => <AccountRow key={a.id} account={a} isChosen={a.id === chosen?.id} />)}
              </ul>
            </section>
          ))}
        </div>
        {isPC && chosen && <section className="pane" aria-label={chosen.name}><AccountPane key={chosen.id} account={chosen} /></section>}
      </div>
    </main>
  );
}

function AccountRow({ account: a, isChosen }: { account: Account; isChosen: boolean }) {
  const { change } = useStore();
  const isPC = useIsPC();
  const [open, setOpen] = useState<'check' | 'edit' | null>(null);
  const { onContextMenu, menu } = useMenu(a.name, () => (a.closed
    ? [{ icon: 'account', label: 'Open again', onClick: () => void change(`Opened ${a.name} again.`, () => engine.reopenAccount(a.id)) }]
    : [{ icon: 'check', label: 'Check the balance', onClick: () => setOpen('check') }, { icon: 'edit', label: 'Nicknames and closing', onClick: () => setOpen('edit') }]));
  const kind = ACCOUNT_KINDS[a.type].label;
  const detail = isBelowZero(a) ? 'Below zero. Check the balance' : a.name === kind ? null : kind;
  return (
    <li>
      <a className="list-row" data-row {...link(href('accounts', a.id))} title={isPC ? a.name : undefined} aria-current={isChosen || undefined} onContextMenu={isPC ? onContextMenu : undefined}>
        <span className={`tile tile-m account-tile account-${a.type}`} aria-hidden="true"><Icon name={ACCOUNT_KINDS[a.type].icon} /></span>
        <span className="list-text"><span>{a.name}</span>{!isPC && detail && <small className={isBelowZero(a) ? 'over' : undefined}>{detail}</small>}</span>
        <span className={isBelowZero(a) ? 'row-amount over' : 'row-amount'}>{accountBalance(a)}</span>
      </a>
      {menu}
      {open === 'check' && <ReconcileSheet account={a} onClose={() => setOpen(null)} />}
      {open === 'edit' && <EditAccountSheet account={a} onCheck={() => setOpen('check')} onClose={() => setOpen(null)} onGone={() => go('#/accounts', { replace: true })} />}
    </li>
  );
}

/** Cash and savings cannot really be under zero, so something was missed. */
const isBelowZero = (a: Account) => !a.closed && a.balance < 0 && (a.type === 'cash' || a.type === 'wallet');

function AccountPane({ account: a }: { account: Account }) {
  const { accounts, logs, change } = useStore();
  const [open, setOpen] = useState<'check' | 'edit' | null>(null);
  const [editing, setEditing] = useState<Log | null>(null);
  const own = logs.filter(l => l.accountId === a.id || l.toAccountId === a.id);
  const isPC = useIsPC();
  const others = accounts.filter(x => x.id !== a.id);
  const isOwed = isDebt(a.type) && a.balance < 0;
  return (
    <>
      {isPC ? (
        <header className="pane-head">
          <h2>{a.closed ? a.name : (
            <NameField label="Account name" name={a.name} isTaken={name => others.some(x => x.name.toLowerCase() === name.toLowerCase())}
              onRename={name => void change(`Changed ${name}.`, () => engine.renameAccount(a.id, name), () => engine.renameAccount(a.id, a.name))} />
          )}</h2>
          <p className="pane-line">{[a.name !== ACCOUNT_KINDS[a.type].label && ACCOUNT_KINDS[a.type].label, a.offBudget && 'Outside the budget'].filter(Boolean).join(', ')}</p>
          {a.closed
            ? <button type="button" className="button tonal" onClick={() => void change(`Opened ${a.name} again.`, () => engine.reopenAccount(a.id))}>Open again</button>
            : (
              <>
                <button type="button" className="button tonal" onClick={() => setOpen('check')}><Icon name="check" />Check the balance</button>
                <button type="button" className="icon-button" aria-label="Nicknames and closing" title="Nicknames and closing" onClick={() => setOpen('edit')}><Icon name="edit" /></button>
              </>
            )}
        </header>
      ) : (
        <header className="top-bar">
          <button type="button" className="icon-button" aria-label="Back to accounts" onClick={() => goUp('#/accounts')}><Icon name="back" /></button>
          <h1>{a.name}</h1>
          <div className="top-bar-actions">
            {!a.closed && <button type="button" className="icon-button" aria-label="Edit account" onClick={() => setOpen('edit')}><Icon name="edit" /></button>}
          </div>
        </header>
      )}
      <div className={isPC ? 'pane-body detail' : 'page detail'}>
        <section className="figure">
          <p className="big">{inr(isOwed ? -a.balance : a.balance)}</p>
          <p className="figure-label">{isOwed ? 'owed' : a.closed ? 'closed' : 'in this account'}{!isPC && a.offBudget && ', outside the budget'}</p>
          {isBelowZero(a) && <p className="figure-note">It can’t really be below zero. An entry is missing, or the opening balance was more.</p>}
          {!isPC && <div className="button-row">
            {a.closed
              ? <button type="button" className="button tonal" onClick={() => void change(`Opened ${a.name} again.`, () => engine.reopenAccount(a.id))}>Open again</button>
              : <button type="button" className="button tonal" onClick={() => setOpen('check')}><Icon name="check" />Check the balance</button>}
          </div>}
        </section>
        {own.length ? <Ledger logs={own} accountId={a.id} onOpen={setEditing} /> : <p className="hint">Nothing logged here yet.</p>}
      </div>
      {open === 'check' && <ReconcileSheet account={a} onClose={() => setOpen(null)} />}
      {open === 'edit' && <EditAccountSheet account={a} onCheck={() => setOpen('check')} onClose={() => setOpen(null)} onGone={() => go('#/accounts', { replace: true })} />}
      {editing && <EditSheet key={editing.id} log={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
