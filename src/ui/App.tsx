import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { APP_NAME } from '../app.config';
import * as engine from '../engine';
import type { Account, Log, LogDraft, NewAccountInput } from '../engine';
import type { Habit } from '../parser/types';
import { AccountsSheet } from './AccountsSheet';
import { EditSheet } from './EditSheet';
import { dateKey, inr, spending } from './format';
import { Icon } from './Icon';
import { Ledger } from './Ledger';
import { saveFile } from './platform';
import { QuickLog } from './QuickLog';
import type { Learned } from './QuickLog';

type Status = 'opening' | 'ready' | 'elsewhere' | 'failed';
type Notice = { text: string; undo?: () => Promise<void> };

const EXAMPLES = ['Auto 80 cash', 'Lunch 240 with my SBI card', '2 coffees 180 each, HDFC credit card', 'Kal petrol 500 cash'];

// React runs effects twice in development; the engine must start once.
let starting: Promise<void> | null = null;

export function App() {
  const [status, setStatus] = useState<Status>('opening');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Log | null>(null);
  const [showsAccounts, setShowsAccounts] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  const refresh = useCallback(async () => {
    const [nextAccounts, nextLogs] = await Promise.all([engine.listAccounts(), engine.listLogs()]);
    setAccounts(nextAccounts);
    setLogs(nextLogs);
  }, []);

  useEffect(() => {
    starting ??= engine.start();
    starting.then(refresh).then(
      () => setStatus('ready'),
      error => {
        console.error(error);
        setStatus(error instanceof engine.OpenElsewhereError ? 'elsewhere' : 'failed');
      },
    );
  }, [refresh]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.undo ? 8000 : 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Runs a change, then reloads. Says so when it did not work. */
  const run = useCallback(
    async <T,>(work: () => Promise<T>): Promise<{ value: T } | null> => {
      try {
        const value = await work();
        await refresh();
        return { value };
      } catch (error) {
        console.error(error);
        setNotice({ text: `That didn’t work. ${error instanceof Error ? error.message : 'Try again.'}` });
        await refresh().catch(() => undefined);
        return null;
      }
    },
    [refresh],
  );

  const learn = async (learned: Learned[]) => {
    const byPhrase = new Map(learned.map(l => [l.phrase, l.accountId]));
    for (const [phrase, accountId] of byPhrase) {
      for (const account of await engine.listAccounts()) {
        const others = account.aliases.filter(a => a !== phrase);
        if (account.id === accountId) await engine.setAliases(account, [...others, phrase]);
        else if (others.length !== account.aliases.length) await engine.setAliases(account, others);
      }
    }
    return [...byPhrase];
  };

  const save = async (drafts: LogDraft[], learned: Learned[]) => {
    const done = await run(async () => {
      const ids = await engine.saveLogs(drafts);
      return { ids, learned: await learn(learned) };
    });
    if (!done) return false;
    const { ids, learned: known } = done.value;
    setFresh(new Set(ids));
    const total = drafts.reduce((sum, d) => sum + d.amount, 0);
    const lesson = known
      .map(([phrase, id]) => ` “${phrase}” now means ${accounts.find(a => a.id === id)?.name}.`)
      .join('');
    setNotice({
      text: `Saved ${drafts.length > 1 ? `${drafts.length} entries, ` : ''}${inr(total)}.${lesson}`,
      undo: async () => {
        await run(() => engine.removeLogs(ids));
      },
    });
    return true;
  };

  const saveEdit = async (log: Log, draft: LogDraft) => {
    setEditing(null);
    const done = await run(() => engine.replaceLog(log.id, draft));
    if (!done) return;
    setFresh(new Set([done.value]));
    setNotice({ text: 'Changes saved.', undo: async () => void (await run(() => engine.replaceLog(done.value, log))) });
  };

  const remove = async (log: Log) => {
    setEditing(null);
    const done = await run(() => engine.removeLogs([log.id]));
    if (done) setNotice({ text: `Deleted ${log.item || 'entry'}.`, undo: async () => void (await run(() => engine.saveLogs([log]))) });
  };

  const addAccount = async (account: NewAccountInput) => (await run(() => engine.addAccount(account)))?.value ?? null;

  const exportBackup = async () => {
    try {
      const saved = await saveFile(`${APP_NAME.toLowerCase()}-${dateKey(new Date())}.zip`, await engine.exportBackup());
      if (saved) setNotice({ text: 'Backup saved. Actual Budget can open it too.' });
    } catch (error) {
      console.error(error);
      setNotice({ text: 'The backup couldn’t be made. Try again.' });
    }
  };

  const restore = async (file: File) => {
    setShowsAccounts(false);
    const done = await run(async () => engine.restoreBackup(await file.arrayBuffer(), file.name));
    if (done) setNotice({ text: 'Backup restored.', undo: async () => void (await run(done.value)) });
  };

  const habits = useMemo(() => {
    const map = new Map<string, Habit>();
    for (const log of logs) {
      const key = log.item.toLowerCase();
      if (log.type !== 'transfer' && key && !map.has(key)) map.set(key, { category: log.category ?? undefined, accountId: log.accountId });
    }
    return map;
  }, [logs]);
  const usedIds = useMemo(() => new Set(logs.flatMap(l => (l.toAccountId ? [l.accountId, l.toAccountId] : [l.accountId]))), [logs]);
  const categories = useMemo(() => (status === 'ready' ? engine.listCategories() : []), [status]);

  const today = new Date();
  const month = dateKey(today).slice(0, 7);
  const spent = logs.filter(l => l.date.startsWith(month)).reduce((sum, l) => sum + spending(l), 0);

  const page = useRef<HTMLElement>(null);
  // A new entry can land above or below what is on screen.
  useEffect(() => {
    page.current?.querySelector('.fresh')?.scrollIntoView({ block: 'nearest' });
  }, [fresh]);

  if (status === 'elsewhere' || status === 'failed') {
    return (
      <main className="blocked">
        <h1>{status === 'elsewhere' ? `${APP_NAME} is open in another tab` : `${APP_NAME} couldn’t open your budget`}</h1>
        <p>
          {status === 'elsewhere'
            ? 'Only one tab can use your budget at a time. Close the other one, then try again.'
            : 'Your entries are still on this device. Private windows and full storage are the usual causes.'}
        </p>
        <button type="button" className="button filled" onClick={() => location.reload()}>Try again</button>
      </main>
    );
  }

  return (
    <div className="app" aria-busy={status === 'opening'}>
      <header className="app-bar">
        <h1>{APP_NAME}</h1>
        {status === 'ready' && logs.length > 0 && (
          <p><strong>{inr(spent)}</strong> spent in {today.toLocaleDateString('en-IN', { month: 'long' })}</p>
        )}
        <button type="button" className="icon-button" aria-label="Accounts" disabled={status !== 'ready'} onClick={() => setShowsAccounts(true)}>
          <Icon name="account" />
        </button>
      </header>

      <div className="dock">
        {status === 'ready' ? (
          <QuickLog
            text={text}
            onText={setText}
            accounts={accounts}
            categories={categories}
            habits={habits}
            onSave={save}
            onCreateAccount={addAccount}
            onOpenAccounts={() => setShowsAccounts(true)}
          />
        ) : (
          <p className="hint opening">Opening your budget…</p>
        )}
      </div>

      <main ref={page} className="page">
        {status === 'ready' && logs.length === 0 && (
          <div className="empty">
            <h2>Say it the way you’d text a friend</h2>
            <p>Type it, or dictate with your keyboard’s mic. You check what was understood before anything is saved.</p>
            <ul>
              {EXAMPLES.map(example => (
                <li key={example}>
                  <button type="button" className="example" onClick={() => setText(example)}>{example}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Ledger logs={logs} accounts={accounts} onOpen={setEditing} fresh={fresh} />
      </main>

      <div className="snackbar-area" role="status">
        {notice && (
          <div className="snackbar">
            <span>{notice.text}</span>
            {notice.undo && (
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  void notice.undo!();
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>

      {editing && (
        <EditSheet
          key={editing.id}
          log={editing}
          accounts={accounts}
          categories={categories}
          onSave={draft => void saveEdit(editing, draft)}
          onDelete={() => void remove(editing)}
          onClose={() => setEditing(null)}
        />
      )}
      {showsAccounts && (
        <AccountsSheet
          accounts={accounts}
          usedIds={usedIds}
          onAdd={addAccount}
          onRemove={a => void run(() => engine.removeUnusedAccount(a.id))}
          onAliases={(a, aliases) => void run(() => engine.setAliases(a, aliases))}
          onExport={() => void exportBackup()}
          onRestore={file => void restore(file)}
          onClose={() => setShowsAccounts(false)}
        />
      )}
    </div>
  );
}
