import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ACCENTS } from './theme';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

/** The colours of one block of tokens.css, as [light, dark]. */
function colorsOf(block: string): Record<string, [string, string]> {
  return Object.fromEntries([...block.matchAll(/--([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(m => [m[1]!, [m[2]!, m[3]!]]));
}
const base = colorsOf(css.slice(0, css.indexOf('}')));
const tokensOf = (accent: string) => {
  const start = css.search(new RegExp(`^:root\\[data-accent='${accent}'\\]`, 'm'));
  return start < 0 ? base : { ...base, ...colorsOf(css.slice(start, css.indexOf('}', start))) };
};

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

/** Everything that is written on something, in Standard or in Playful. */
const PAPER = ['surface', 'surface-container-lowest', 'surface-container-low', 'surface-container', 'surface-container-high'];
const TEXT: [ink: string, papers: string[]][] = [
  ['on-surface', [...PAPER, 'surface-container-highest']],
  ['on-surface-variant', [...PAPER, 'surface-container-highest']],
  ['primary', PAPER],
  ['error', PAPER],
  ['tertiary', PAPER],
  ...['primary', 'secondary', 'tertiary', 'error'].flatMap((c): [string, string[]][] => [[`on-${c}`, [c]], [`on-${c}-container`, [`${c}-container`]]]),
  ['inverse-on-surface', ['inverse-surface']],
  ['inverse-primary', ['inverse-surface']],
];

describe.each(ACCENTS)('%s', accent => {
  const tokens = tokensOf(accent);
  it.each([['light', 0], ['dark', 1]] as const)('can be read in %s', (_mode, i) => {
    const hard = TEXT.flatMap(([ink, papers]) => papers.map(paper => ({ ink, paper, ratio: contrast(tokens[ink]![i], tokens[paper]![i]) }))).filter(p => p.ratio < 4.5);
    expect(hard).toEqual([]);
  });
});

it('has a set of colours for every accent', () => {
  for (const accent of ACCENTS.slice(1)) expect(tokensOf(accent).primary).not.toEqual(base.primary);
});
