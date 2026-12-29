import { useSyncExternalStore } from 'react';

/** What the user picked under Settings, kept on this device so the first paint already has it. */
export type Theme = 'system' | 'light' | 'dark';
/** Playful is for computers. A phone always shows Standard. */
export type Style = 'standard' | 'playful';
/** The same names, in the same order, as in scripts/theme.mjs. The first is the default. */
export const ACCENTS = ['purple', 'blue', 'teal', 'green', 'olive', 'amber', 'orange', 'rose', 'brown', 'slate', 'mono', 'midnight'] as const;
export type Accent = (typeof ACCENTS)[number];
export type Look = { theme: Theme; accent: Accent; style: Style };

const THEMES: Theme[] = ['system', 'light', 'dark'];
const STYLES: Style[] = ['standard', 'playful'];
const saved = <T extends string>(key: string, options: readonly T[]): T => {
  const value = localStorage.getItem(key);
  return options.find(o => o === value) ?? options[0]!;
};

let look: Look | null = null;
const listeners = new Set<() => void>();
export const currentLook = (): Look => (look ??= { theme: saved('theme', THEMES), accent: saved('accent', ACCENTS), style: saved('style', STYLES) });

/** index.html does the same before the first paint. */
function paint() {
  const { theme, accent, style } = currentLook();
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  root.dataset.accent = accent;
  root.dataset.style = style;
  paintSystemBars();
}

/** Colours the phone's status bar and the title bar of the Windows app like the top of the page. */
export function paintSystemBars() {
  const color = getComputedStyle(document.body).backgroundColor;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

export function setLook(change: Partial<Look>) {
  look = { ...currentLook(), ...change };
  for (const [key, value] of Object.entries(look)) localStorage.setItem(key, value);
  paint();
  listeners.forEach(l => l());
}

export function startTheme() {
  paint();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
}

export const useLook = () => useSyncExternalStore(
  listener => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  currentLook,
);
