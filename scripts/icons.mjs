// Renders public/icon.svg to the sizes the manifest and Android need.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = await readFile(new URL('../public/icon.svg', import.meta.url), 'utf8');
const square = svg.replace(' rx="112"', '');
const mark = svg.replace(/<rect[^>]*\/>/, '');
const at = (s, scale) => `<div style="display:grid;place-items:center;width:100vw;height:100vh">${s.replace('<svg', `<svg width="${scale}%" height="${scale}%"`)}</div>`;

const RES = '../android/app/src/main/res';
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const jobs = [
  ['../public/icon-192.png', 192, svg, 100],
  ['../public/icon-512.png', 512, svg, 100],
  ['../public/icon-maskable.png', 512, square, 100],
  ...(process.argv.includes('--android')
    ? Object.entries(densities).flatMap(([name, d]) => [
        [`${RES}/mipmap-${name}/ic_launcher.png`, 48 * d, svg, 100],
        [`${RES}/mipmap-${name}/ic_launcher_round.png`, 48 * d, svg.replace('rx="112"', 'rx="256"'), 100],
        [`${RES}/mipmap-${name}/ic_launcher_foreground.png`, 108 * d, mark, 66],
      ])
    : []),
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [path, size, source, scale] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}</style>${at(source, scale)}`);
  await writeFile(new URL(path, import.meta.url), await page.screenshot({ omitBackground: true }));
}
await browser.close();
