import { useState } from 'react';

import * as engine from '../engine';
import type { Account, Log } from '../engine';
import { ACCOUNT_KINDS, accountBalance, EditAccountSheet, isDebt, ReconcileSheet } from './AccountSheets';
import { EditSheet } from './EditSheet';
import { inr } from './format';
import { Icon } from './Icon';
import { Ledger } from './Ledger';
import { SettingsButton, TopBar } from './parts';
import { go, goUp, href, link } from './router';
import { useStore } from './store';

export function AccountsPage({ accountId, onAdd }: { accountId?: string; onAdd: () => void }) {
  const { accounts, accountById } = useStore();
  const chosen = accountId ? accountById.get(accountId) : undefined;
  const open = accounts.filter(a => !a.closed);
  const sections = [
    { title: 'Cash and bank', accounts: open.filter(a => !a.offBudget && a.type !== 'credit') },
    { title: 'Credit cards', accounts: open.filter(a => !a.offBudget && a.type === 'credit') },
    { title: 'Outside the budget', accounts: open.filter(a => a.offBudget) },
    { title: 'Closed', accounts: accounts.filter(a => a.closed) },
  ].filter(s => s.accounts.length);
  const has = open.filter(a => a.balance > 0).reduce((s, a) => s + a.balance, 0);
  const owes = open.filter(a => a.balance < 0).reduce((s, a) => s - a.balance, 0);

  return (
    <main className="split" data-detail={chosen ? true : undefined}>
      <div className="split-main">
        <TopBar title="Accounts">
          <button type="button" className="icon-button" aria-label="Add an account" onClick={onAdd}><Icon name="add" /></button>
          <SettingsButton />
        </TopBar>
        <div className="page">
          <section className="hero" aria-label="Net worth">
            <p className="hero-label">Net worth</p>
            <p className="hero-amount">{inr(has - owes)}</p>
            {owes > 0 && <p className="hero-note">{inr(has)} you have, {inr(owes)} you owe</p>}
          </section>
          {sections.map(s => (
            <section key={s.title} className="list-section">
              <h2><span>{s.title}</span>{s.title !== 'Closed' && s.accounts.length > 1 && <span>{inr(s.accounts.reduce((t, a) => t + a.balance, 0))}</span>}</h2>
              <ul className="group">
                {s.accounts.map(a => (
                  <li key={a.id} className={a.id === chosen?.id ? 'chosen' : undefined}>
                    <a className="list-row" {...link(href('accounts', a.id))} aria-current={a.id === chosen?.id || undefined}>
                      <span className={`tile tile-m account-tile account-${a.type}`} aria-hidden="true"><Icon name={ACCOUNT_KINDS[a.type].icon} /></span>
                      <span className="list-text"><span>{a.name}</span><small>{ACCOUNT_KINDS[a.type].label}</small></span>
                      <span className="row-amount">{accountBalance(a)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="add-more"><button type="button" className="button tonal" onClick={onAdd}><Icon name="add" />Add an account</button></div>
        </div>
      </div>
      {chosen && <AccountPane key={chosen.id} account={chosen} />}
    </main>
  );
}

function AccountPane({ account: a }: { account: Account }) {
  const { logs, change } = useStore();
  const [open, setOpen] = useState<'check' | 'edit' | null>(null);
  const [editing, setEditing] = useState<Log | null>(null);
  const own = logs.filter(l => l.accountId === a.id || l.toAccountId === a.id);
  return (
    <section className="split-detail" aria-label={a.name}>
      <header className="top-bar">
        <button type="button" className="icon-button" aria-label="Back to accounts" onClick={() => goUp('#/accounts')}><Icon name="back" className="narrow-only" /><Icon name="close" className="wide-only" /></button>
        <h1>{a.name}</h1>
        <div className="top-bar-actions">
          {!a.closed && <button type="button" className="icon-button" aria-label="Edit account" onClick={() => setOpen('edit')}><Icon name="edit" /></button>}
        </div>
      </header>
      <div className="page detail">
        <section className="figure">
          <p className="big">{inr(isDebt(a.type) && a.balance < 0 ? -a.balance : a.balance)}</p>
          <p className="figure-label">{isDebt(a.type) && a.balance < 0 ? 'owed' : a.closed ? 'closed' : 'in this account'}{a.offBudget && ', outside the budget'}</p>
          <div className="button-row">
            {a.closed
              ? <button type="button" className="button tonal" onClick={() => void change(`Opened ${a.name} again.`, () => engine.reopenAccount(a.id))}>Open again</button>
              : <button type="button" className="button tonal" onClick={() => setOpen('check')}><Icon name="check" />Check the balance</button>}
          </div>
        </section>
        {own.length ? <Ledger logs={own} accountId={a.id} onOpen={setEditing} /> : <p className="hint">Nothing logged here yet.</p>}
      </div>
      {open === 'check' && <ReconcileSheet account={a} onClose={() => setOpen(null)} />}
      {open === 'edit' && <EditAccountSheet account={a} onClose={() => setOpen(null)} onGone={() => go('#/accounts', { replace: true })} />}
      {editing && <EditSheet key={editing.id} log={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
