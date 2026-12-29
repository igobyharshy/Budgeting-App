import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

import { currentDevice } from './device';

/** Addresses look like #/budget/2026-12/<category id>. */
export const PAGES = ['log', 'budget', 'bills', 'accounts', 'insights', 'settings'] as const;
export type Page = (typeof PAGES)[number];
export type Route = { page: Page; args: string[] };

const read = () => location.hash.replace(/^#\/?/, '');
const listeners = new Set<() => void>();
let current = typeof location === 'undefined' ? '' : read();

function parse(path: string): Route {
  const [page, ...args] = path.split('/').map(decodeURIComponent);
  return { page: PAGES.find(p => p === page) ?? 'log', args };
}

const depth = (path: string) => path.split('/').filter(Boolean).length;
const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * On a phone, going into something slides forward and coming out slides back.
 * Tabs, and everything on a computer, change at once: they are used too often to wait for.
 */
function show(next: string) {
  if (next === current) return;
  const [a, b] = [parse(current), parse(next)];
  const isInside = (r: Route) => r.page === 'settings' || r.page === 'insights';
  const isTab = a.page !== b.page && !isInside(a) && !isInside(b);
  const isMonth = a.page === b.page && a.args.length === b.args.length;
  const kind = isInside(b) || (!isInside(a) && depth(next) >= depth(current)) ? 'forward' : 'back';
  const update = () => {
    current = next;
    listeners.forEach(l => l());
  };
  if (isTab || isMonth || currentDevice() === 'pc' || !document.startViewTransition || isStill() || document.hidden) return update();
  document.documentElement.dataset.nav = kind;
  const transition = document.startViewTransition(() => flushSync(update));
  // A second tap while one runs skips it, which is fine.
  transition.ready.catch(() => undefined);
  transition.finished.catch(() => undefined);
}

if (typeof window !== 'undefined') window.addEventListener('popstate', () => show(read()));

export const href = (...parts: (string | undefined)[]) => `#/${parts.filter(p => p !== undefined).map(p => encodeURIComponent(p)).join('/')}`;

/** How many of our own steps are behind this one, so Back never leaves the app by surprise. */
const stepsBehind = () => (history.state as { step?: number } | null)?.step ?? 0;

export function go(to: string, { replace = false } = {}) {
  const next = to.replace(/^#\/?/, '');
  if (next === current) return;
  if (replace) history.replaceState(history.state, '', to);
  else history.pushState({ step: stepsBehind() + 1 }, '', to);
  show(next);
}

/** The page above this one. Uses the browser's Back when we came from there. */
export function goUp(to: string) {
  if (stepsBehind() > 0) history.back();
  else go(to, { replace: true });
}

/** For Android's Back. False on the first page, where Back leaves the app. */
export function goBack(): boolean {
  if (stepsBehind() > 0) history.back();
  else if (parse(current).page !== 'log') go('#/', { replace: true });
  else return false;
  return true;
}

export function useRoute(): Route {
  const path = useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => current,
  );
  return parse(path);
}

/** For plain links: keeps new-tab clicks working and avoids a reload of the hash. */
export const link = (to: string) => ({
  href: to,
  onClick: (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    go(to);
  },
});
