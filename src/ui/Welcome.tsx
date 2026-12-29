import { useState } from 'react';

import { APP_NAME } from '../app.config';
import * as engine from '../engine';
import type { Account, Log } from '../engine';
import { TEMPLATE } from '../engine/looks';
import { guessMeta } from '../engine/meta';
import type { AccountType } from '../parser/types';
import { ACCOUNT_KINDS, isDebt, signFor } from './AccountSheets';
import { useIsPC } from './device';
import { inr, textToSigned } from './format';
import { CategoryIcon, Icon } from './Icon';
import { MoneyField, SelectField, TextField } from './parts';
import { go } from './router';
import { useStore } from './store';
import { SyncSheet } from './SyncSheet';

const DONE = 'welcomed';

/** Only a budget nobody has touched starts here. */
export const needsWelcome = (accounts: Account[], logs: Log[]) =>
  !localStorage.getItem(DONE) && logs.length === 0 && accounts.every(a => a.name === 'Cash' && a.balance === 0);

type NewOne = { name: string; type: AccountType; text: string };
const STARTERS = new Set(TEMPLATE.flatMap(g => g.categories.filter(c => c.isStarter).map(c => c.name)));

const LOOKS = new Map(TEMPLATE.flatMap(g => g.categories.map(c => [c.name, c.look])));

/** What one sentence turns into. A picture of the app, not a part of it. */
function Example() {
  const rows = [{ item: 'Swiggy', category: 'Eating out', account: 'UPI', amount: 42000 }, { item: 'Auto', category: 'Transport', account: 'Cash', amount: 18000 }];
  return (
    <figure className="welcome-example">
      <figcaption>You type one line. This is what gets logged.</figcaption>
      <p className="sentence-marks"><mark className="read-item">swiggy</mark> <mark className="read-amount">420</mark> <mark>upi</mark>, <mark className="read-item">auto</mark> <mark className="read-amount">180</mark> <mark>cash</mark></p>
      <ul>
        {rows.map(r => {
          const look = LOOKS.get(r.category);
          return <li key={r.item}>{look && <CategoryIcon icon={look.icon} hue={look.hue} />}<span className="row-item">{r.item}</span><span>{look && r.category}</span><span>{r.account}</span><span className="row-amount">{inr(r.amount)}</span></li>;
        })}
      </ul>
    </figure>
  );
}

export function Welcome({ onDone }: { onDone: () => void }) {
  const { run } = useStore();
  const isPC = useIsPC();
  const [step, setStep] = useState(0);
  const [cash, setCash] = useState('');
  const [added, setAdded] = useState<NewOne[]>([]);
  const [draft, setDraft] = useState<NewOne>({ name: '', type: 'bank', text: '' });
  const [names, setNames] = useState<ReadonlySet<string>>(STARTERS);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showsGaps, setShowsGaps] = useState(false);

  const finish = (to = '#/') => {
    localStorage.setItem(DONE, '1');
    go(to, { replace: true });
    onDone();
  };
  const balanceOf = (a: NewOne) => signFor(a.type, textToSigned(a.text) ?? 0);
  const isGood = (a: NewOne) =>
    Boolean(a.name.trim() && textToSigned(a.text) !== null && ![...added.map(x => x.name), 'Cash'].some(n => n.toLowerCase() === a.name.trim().toLowerCase()));
  // A filled-in form counts even when the user goes straight to Next.
  const all = isGood(draft) ? [...added, draft] : added;
  const cashAmount = textToSigned(cash);
  const ready = all.filter(a => !engine.isTrackedOnly(a.type)).reduce((s, a) => s + balanceOf(a), cashAmount ?? 0);
  const clash = draft.name.trim() && !isGood(draft) && textToSigned(draft.text) !== null ? 'You already have one with this name.' : showsGaps && !draft.name.trim() && draft.text.trim() ? 'What is it called?' : null;

  const save = async () => {
    setIsSaving(true);
    const done = await run(async () => {
      const have = await engine.listAccounts();
      const wallet = have.find(a => a.name === 'Cash');
      if (cashAmount) {
        // Made again with its balance, so that it counts as an opening balance and not as an entry.
        if (wallet) await engine.closeAccount(wallet.id);
        await engine.addAccount({ name: 'Cash', type: 'cash', balance: cashAmount });
      }
      for (const a of all) {
        if (have.some(h => h.name.toLowerCase() === a.name.trim().toLowerCase())) continue;
        await engine.addAccount({ name: a.name, type: a.type, bank: guessMeta(a.name).bank, balance: balanceOf(a) });
      }
      await engine.chooseCategories(names);
    });
    setIsSaving(false);
    if (done) finish(ready > 0 ? '#/budget' : '#/');
  };

  if (step === 0) {
    return (
      <main className="welcome welcome-start">
        <div className="welcome-body">
          <Icon name="mark" className="welcome-mark" />
          <h1>Give every rupee a job, just by saying what you spent.</h1>
          <p>{APP_NAME} keeps your budget on this device. No bank login, ever.</p>
        </div>
        <div className="welcome-actions">
          <button type="button" className="button filled big-button" onClick={() => setStep(1)}>Set up my budget</button>
          <button type="button" className="button tonal big-button" onClick={() => finish()}>Just start logging</button>
          <button type="button" className="button text" onClick={() => setIsSyncing(true)}>I have an account</button>
        </div>
        {isPC && <Example />}
        {isSyncing && <SyncSheet startsAtSignIn onClose={() => setIsSyncing(false)} />}
      </main>
    );
  }
  return (
    <main className="welcome">
      <header>
        <button type="button" className="icon-button" aria-label="Back" title="Back" onClick={() => setStep(step - 1)}><Icon name="back" /></button>
        <p>Step {step} of 2</p>
      </header>
      {step === 1 && (
        <form className="welcome-body" noValidate onSubmit={e => {
          e.preventDefault();
          // Something typed that can't be used is a mistake to fix, not one to leave out.
          const isLeft = Boolean(draft.name.trim() || draft.text.trim()) && !isGood(draft);
          if (cashAmount !== null && !isLeft) return setStep(2);
          setShowsGaps(true);
          const form = e.currentTarget;
          requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
        }}>
          <h1>What money do you have?</h1>
          <p>Rough numbers are fine. You can correct them any time.</p>
          <MoneyField label="Cash in your wallet" value={cash} autoFocus={isPC} onChange={e => setCash(e.target.value)} error={cashAmount === null ? 'Enter an amount.' : null} />
          {added.length > 0 && (
            <ul className="group">
              {added.map(a => (
                <li key={a.name} className="list-row">
                  <span className={`tile tile-m account-tile account-${a.type}`}><Icon name={ACCOUNT_KINDS[a.type].icon} /></span>
                  <span className="list-text"><span>{a.name}</span></span>
                  <span className="row-amount">{isDebt(a.type) ? `${inr(Math.abs(balanceOf(a)))} owed` : inr(balanceOf(a))}</span>
                  <button type="button" className="icon-button" aria-label={`Remove ${a.name}`} onClick={() => setAdded(added.filter(x => x !== a))}><Icon name="close" /></button>
                </li>
              ))}
            </ul>
          )}
          <fieldset className="card new-account">
              <legend className="sr-only">Another account</legend>
              <TextField label="Bank account or card" placeholder="HDFC Savings" autoCapitalize="words" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value, type: guessMeta(e.target.value).type })} error={clash} />
              <div className="field-pair">
                <SelectField label="Kind" value={draft.type} onChange={v => setDraft({ ...draft, type: v as AccountType })}>
                  {Object.entries(ACCOUNT_KINDS).map(([value, k]) => <option key={value} value={value}>{k.label}</option>)}
                </SelectField>
                <MoneyField label={isDebt(draft.type) ? 'You owe' : 'Balance'} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} error={textToSigned(draft.text) === null ? 'Enter an amount.' : null} />
              </div>
              <button type="button" className="button tonal" hidden={!isPC && !isGood(draft)} style={{ visibility: isGood(draft) ? undefined : 'hidden' }} onClick={() => { if (isGood(draft)) { setAdded([...added, { ...draft, name: draft.name.trim() }]); setDraft({ name: '', type: 'bank', text: '' }); } }}><Icon name="add" />Add another</button>
            </fieldset>
          <div className="welcome-actions">
            <button type="submit" className="button filled big-button" aria-disabled={cashAmount === null}>Choose categories</button>
          </div>
        </form>
      )}
      {step === 2 && (
        <form className="welcome-body" onSubmit={e => { e.preventDefault(); if (!isSaving) void save(); }}>
          <h1>What do you spend it on?</h1>
          <p>Pick what fits. You can rename, add and remove them later.</p>
          {TEMPLATE.map(g => (
            <fieldset key={g.group} className="pick-group">
              <legend>{g.group}</legend>
              {g.categories.map(c => (
                <label key={c.name} className="pick">
                  <input type="checkbox" checked={names.has(c.name)} onChange={e => { const next = new Set(names); if (e.target.checked) next.add(c.name); else next.delete(c.name); setNames(next); }} />
                  <CategoryIcon icon={c.look.icon} hue={c.look.hue} size="s" /><span>{c.name}</span>{names.has(c.name) && <Icon name="check" />}
                </label>
              ))}
            </fieldset>
          ))}
          <div className="welcome-actions">
            <button type="submit" className="button filled big-button" aria-disabled={isSaving || names.size === 0}>
              {isSaving ? 'Setting up your budget…' : ready > 0 ? `Start with ${inr(ready)}` : 'Start'}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
