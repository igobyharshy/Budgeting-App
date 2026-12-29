import { useEffect, useRef } from 'react';

type Options<T> = {
  value: T;
  /** Why it cannot be kept as it is, in words, or null when it can. */
  problem: string | null;
  save: (value: T, before: T) => void;
  /** Told when someone leaves with something that cannot be kept. */
  onProblem?: (problem: string) => void;
  /** Also saves this long after the last change, for a form that stands beside what it changes. */
  wait?: number;
};

/**
 * Nothing in this app has a Save button. A form keeps its changes when it closes,
 * when the app goes to the background, and whenever `flush` is called.
 */
export function useAutoSave<T>({ value, problem, save, onProblem, wait }: Options<T>) {
  const kept = useRef(value);
  const isOver = useRef(false);
  const flush = (isLeaving = false) => {
    if (isOver.current || JSON.stringify(value) === JSON.stringify(kept.current)) return;
    if (problem) return isLeaving ? onProblem?.(problem) : undefined;
    const before = kept.current;
    kept.current = value;
    save(value, before);
  };
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && latest.current();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      latest.current(true);
    };
  }, []);
  const now = JSON.stringify(value);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => latest.current(), wait);
    return () => clearTimeout(timer);
  }, [now, wait]);
  return {
    flush: () => latest.current(),
    /** For Delete: what was typed no longer matters. */
    drop: () => { isOver.current = true; },
  };
}
