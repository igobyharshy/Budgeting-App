// What the Windows and Android apps know about updates to themselves. The web
// app has no source here: the browser always loads the newest version.
// The other ends are desktop/updates.cjs and AppUpdate.java.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { useSyncExternalStore } from 'react';

export type UpdateView = {
  /** The portable Windows app cannot replace itself, so it opens the download page instead. */
  kind: 'installed' | 'portable' | 'android';
  automatic: boolean;
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'installing' | 'failed';
  /** The newer version, when there is one. */
  latest: { version: string; size: number | null } | null;
  /** 0 to 1, while downloading. */
  progress: number;
  /** Downloading by itself, so there is nothing to ask yet. */
  isQuiet: boolean;
  /** What happened, and what to do about it. */
  error: { title: string; hint: string } | null;
  checkedAt: number | null;
  /** Android has not allowed Spendwell to install updates yet. */
  needsPermission?: boolean;
};

type Source = {
  view: () => Promise<UpdateView | undefined>;
  onChange: (listener: (view: UpdateView) => void) => void;
  check: () => Promise<unknown>;
  update: () => Promise<unknown>;
  cancel: () => Promise<unknown>;
  setAutomatic: (value: boolean) => Promise<unknown>;
};

type DesktopUpdates = {
  ask: (name: 'view' | 'check' | 'update' | 'cancel' | 'setAutomatic', value?: boolean) => Promise<UpdateView | undefined>;
  onChange: Source['onChange'];
};

type AndroidUpdates = {
  view: () => Promise<UpdateView>;
  check: () => Promise<void>;
  update: () => Promise<void>;
  cancel: () => Promise<void>;
  setAutomatic: (options: { value: boolean }) => Promise<void>;
  addListener: (event: 'change', listener: (view: UpdateView) => void) => Promise<unknown>;
};

declare global {
  interface Window {
    /** From desktop/preload.cjs. */
    desktopUpdates?: DesktopUpdates;
  }
}

function findSource(): Source | null {
  const desktop = window.desktopUpdates;
  if (desktop) {
    return {
      view: () => desktop.ask('view'),
      onChange: desktop.onChange,
      check: () => desktop.ask('check'),
      update: () => desktop.ask('update'),
      cancel: () => desktop.ask('cancel'),
      setAutomatic: value => desktop.ask('setAutomatic', value),
    };
  }
  if (Capacitor.getPlatform() !== 'android') return null;
  const android = registerPlugin<AndroidUpdates>('Updates');
  return {
    view: android.view,
    onChange: listener => void android.addListener('change', listener),
    check: android.check,
    update: android.update,
    cancel: android.cancel,
    setAutomatic: value => android.setAutomatic({ value }),
  };
}

export const updates = findSource();

/** The page's own part: the version whose message was closed, and whether to explain Android's question. */
type Shown = UpdateView & { isDismissed: boolean; isExplaining: boolean };

const DISMISSED_KEY = 'update-dismissed';
let current: UpdateView | null = null;
let isExplaining = false;
let shown: Shown | null = null;
const listeners = new Set<() => void>();

function tell() {
  shown = current && { ...current, isDismissed: current.latest?.version === localStorage.getItem(DISMISSED_KEY), isExplaining };
  for (const listener of listeners) listener();
}
const receive = (view: UpdateView | undefined) => {
  if (!view) return;
  current = view;
  tell();
};
updates?.onChange(receive);
// Run from source, the desktop app has no answer.
void updates?.view().then(receive, () => undefined);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Null where the app does not update itself. */
export const useUpdates = (): Shown | null => useSyncExternalStore(subscribe, () => shown);

/** The user wants the update. Android's one-time setting is explained before it opens. */
export function requestUpdate() {
  if (current?.needsPermission) {
    isExplaining = true;
    tell();
  } else void updates?.update();
}

export function answerExplanation(isYes: boolean) {
  isExplaining = false;
  tell();
  if (isYes) void updates?.update();
}

/** Closes the message about this version. The entry that stays, stays. */
export function dismissUpdate() {
  localStorage.setItem(DISMISSED_KEY, current?.latest?.version ?? '');
  tell();
}
