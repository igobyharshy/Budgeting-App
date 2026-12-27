import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import * as engine from '../engine';
import type { Account, Bill, BudgetMonth, Category, Group, Log } from '../engine';
import * as cloud from '../engine/cloud';
import type { Habit } from '../parser/types';
import { dateKey } from './format';

export type Notice = { text: string; undo?: () => Promise<unknown> };
type Status = 'opening' | 'ready' | 'elsewhere' | 'failed';

type Data = {
  accounts: Account[];
  groups: Group[];
  logs: Log[];
  bills: Bill[];
  /** Goes up whenever anything in the budget may have changed. */
  version: number;
};

type Store = Data & {
  status: Status;
  /** YYYY-MM-DD, kept current while the app stays open. */
  today: string;
  /** Every spending category, hidden ones too. */
  categories: Category[];
  categoryById: ReadonlyMap<string, Category>;
  accountById: ReadonlyMap<string, Account>;
  habits: ReadonlyMap<string, Habit>;
  /** The sentence being typed. It waits here when the page changes or the sheet is closed. */
  draft: string;
  setDraft: (text: string) => void;
  notice: Notice | null;
  notify: (notice: Notice | null) => void;
  /** Runs a change, reloads, then syncs. Says so when it did not work. */
  run: <T>(work: () => Promise<T>) => Promise<{ value: T } | null>;
  /** The same for a change that can be taken back. */
  change: (text: string, work: () => Promise<unknown>, undo?: () => Promise<unknown>) => Promise<boolean>;
  refresh: () => Promise<void>;
};

const Context = createContext<Store | null>(null);
export function useStore(): Store {
  const store = use(Context);
  if (!store) throw new Error('No store');
  return store;
}

// React runs effects twice in development; the engine must start once.
let starting: Promise<void> | null = null;

const SYNC_SOON_MS = 1500;
const SYNC_EVERY_MS = 60_000;

const reason = (error: unknown) => (error instanceof Error && error.message ? error.message : 'Try again.');

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('opening');
  const [data, setData] = useState<Data>({ accounts: [], groups: [], logs: [], bills: [], version: 0 });
  const [draft, setDraft] = useState('');
  const [notice, notify] = useState<Notice | null>(null);
  const [today, setToday] = useState(() => dateKey(new Date()));
  const billsRunFor = useRef('');
  const syncSoon = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = useCallback(async () => {
    const [accounts, groups, logs, bills] = await Promise.all([engine.listAccounts(), engine.listGroups(), engine.listLogs(), engine.listBills()]);
    setData(old => ({ accounts, groups, logs, bills, version: old.version + 1 }));
  }, []);

  /** Fetches other devices' changes, then lets bills that are due log themselves once a day. */
  const catchUp = useCallback(async () => {
    const day = dateKey(new Date());
    setToday(day);
    const hasNews = await cloud.sync();
    const { status: now } = cloud.cloudState();
    let ranBills = false;
    // Offline, another device may have logged them already, so they wait.
    if (billsRunFor.current !== day && (now === 'off' || now === 'synced')) {
      await engine.runDueBills().catch(error => console.error('bills', error));
      billsRunFor.current = day;
      ranBills = true;
    }
    if (hasNews || ranBills) {
      await engine.refreshLookups();
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    starting ??= engine.start({ server: cloud.serverAtStart() });
    starting.then(refresh).then(
      () => {
        setStatus('ready');
        void cloud
          .resume()
          .then(async hasNews => {
            if (!hasNews) return;
            await engine.refreshLookups();
            await refresh();
          })
          .then(catchUp);
      },
      (error: unknown) => {
        console.error(error);
        setStatus(error instanceof engine.OpenElsewhereError ? 'elsewhere' : 'failed');
      },
    );
  }, [refresh, catchUp]);

  useEffect(() => {
    if (status !== 'ready') return;
    const wake = () => {
      if (document.visibilityState === 'visible') void catchUp();
    };
    const timer = setInterval(wake, SYNC_EVERY_MS);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [status, catchUp]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(null), notice.undo ? 8000 : 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const lastChange = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback<Store['run']>(
    async work => {
      try {
        // One at a time: when two overlap, the engine can lose the second.
        const mine = lastChange.current.then(work);
        lastChange.current = mine.catch(() => undefined);
        const value = await mine;
        await refresh();
        clearTimeout(syncSoon.current);
        syncSoon.current = setTimeout(() => void cloud.sync().then(hasNews => (hasNews ? refresh() : undefined)), SYNC_SOON_MS);
        return { value };
      } catch (error) {
        console.error(error);
        notify({ text: `That didn’t work. ${reason(error)}` });
        await refresh().catch(() => undefined);
        return null;
      }
    },
    [refresh],
  );

  const change = useCallback<Store['change']>(
    async (text, work, undo) => {
      const done = await run(work);
      if (done) notify({ text, undo: undo && (() => run(undo)) });
      return done !== null;
    },
    [run],
  );

  const store = useMemo((): Store => {
    const categories = data.groups.flatMap(g => g.categories.map(c => (g.hidden ? { ...c, hidden: true } : c)));
    const habits = new Map<string, Habit>();
    for (const log of data.logs) {
      const key = log.item.toLowerCase();
      if (log.type !== 'transfer' && !log.isAdjustment && key && !habits.has(key)) habits.set(key, { category: log.category ?? undefined, accountId: log.accountId });
    }
    return {
      ...data, status, today, categories, habits, draft, setDraft, notice, notify, run, change, refresh,
      categoryById: new Map(categories.map(c => [c.id, c])),
      accountById: new Map(data.accounts.map(a => [a.id, a])),
    };
  }, [data, status, today, draft, notice, run, change, refresh]);

  return <Context value={store}>{children}</Context>;
}

/** A month's budget. Shows the last known numbers while new ones load. */
/** The months asked for since the last change. Going from page to page then shows them at once. */
const seenMonths = { version: -1, months: new Map<string, BudgetMonth>() };

export function useMonth(month: string): BudgetMonth | null {
  const { version, status } = useStore();
  const [known, setKnown] = useState<BudgetMonth | null>(seenMonths.version === version ? (seenMonths.months.get(month) ?? null) : null);
  useEffect(() => {
    if (status !== 'ready') return;
    let isCurrent = true;
    engine.getMonth(month).then(
      next => {
        if (!isCurrent) return;
        if (seenMonths.version !== version) seenMonths.months.clear();
        seenMonths.version = version;
        seenMonths.months.set(month, next);
        setKnown(next);
      },
      error => console.error('month', error),
    );
    return () => {
      isCurrent = false;
    };
  }, [month, version, status]);
  return known?.month === month ? known : null;
}

export const useCloud = () => useSyncExternalStore(cloud.onCloudChange, cloud.cloudState);
