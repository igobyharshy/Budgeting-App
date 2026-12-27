// Draws the logo, a scalloped coin with Material's "eco" leaf, and renders it
// to the sizes the web, Android and Windows need.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// The purple accent's darkest and lightest tones. Inside the app the mark follows the chosen accent.
const INK = '#4d3d75';
const PAPER = '#e9ddff';
const leaf = (await readFile(new URL('../node_modules/@material-symbols/svg-500/rounded/eco-fill.svg', import.meta.url), 'utf8')).match(/ d="([^"]+)"/)[1];

/** Material's 12-sided cookie shape, as a smooth path. */
function cookie(center, radius, depth, sides = 12) {
  const points = Array.from({ length: sides * 30 }, (_, i) => {
    const t = (i / (sides * 30)) * Math.PI * 2;
    const r = radius + depth * Math.cos(sides * t);
    return `${(center + r * Math.sin(t)).toFixed(1)} ${(center - r * Math.cos(t)).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}
const mark = (radius, leafSize, ink = INK, paper = PAPER) =>
  `<path fill="${paper}" d="${cookie(256, radius, radius * 0.05)}"/>` +
  `<path fill="${ink}" d="${leaf}" transform="translate(256 256) scale(${leafSize / 960}) translate(-480 480)"/>`;
const svg = inner => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${inner}</svg>\n`;

const icon = svg(`<rect width="512" height="512" rx="112" fill="${INK}"/>${mark(184, 262)}`);
const square = svg(`<rect width="512" height="512" fill="${INK}"/>${mark(160, 228)}`);
const round = svg(`<circle cx="256" cy="256" r="256" fill="${INK}"/>${mark(172, 246)}`);
const bare = svg(mark(240, 342));
await writeFile(new URL('../public/icon.svg', import.meta.url), icon);
await writeFile(new URL('../src/ui/mark.svg', import.meta.url), svg(mark(240, 342, 'var(--mark-ink)', 'var(--mark-paper)')));

const RES = '../android/app/src/main/res';
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const jobs = [
  ['../public/icon-192.png', 192, icon, 100],
  ['../public/icon-512.png', 512, icon, 100],
  ['../public/icon-maskable.png', 512, square, 100],
  ...(process.argv.includes('--android')
    ? Object.entries(densities).flatMap(([name, d]) => [
        [`${RES}/mipmap-${name}/ic_launcher.png`, 48 * d, icon, 100],
        [`${RES}/mipmap-${name}/ic_launcher_round.png`, 48 * d, round, 100],
        // Android crops the foreground to the middle two thirds.
        [`${RES}/mipmap-${name}/ic_launcher_foreground.png`, 108 * d, bare, 50],
      ])
    : []),
  ...(process.argv.includes('--desktop') ? [['../desktop/icon.png', 512, icon, 100]] : []),
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [path, size, source, scale] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}div{display:grid;place-items:center;width:100vw;height:100vh}svg{width:${scale}%;height:${scale}%}</style><div>${source}</div>`,
  );
  await writeFile(new URL(path, import.meta.url), await page.screenshot({ omitBackground: true }));
}
await browser.close();
