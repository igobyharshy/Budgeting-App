// Installs Spendwell 0.0.1 on this Windows computer, updates it from inside the
// app to 0.0.2, and checks that what was logged is still there. Then it updates
// to 0.0.3 by closing the app, as automatic updates do.
import { chromium, expect } from '@playwright/test';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const PORT = 8765;
const FEED = path.resolve('tests/update/feed');
const APP = path.join(process.env.LOCALAPPDATA, 'Programs', 'spendwell-desktop', 'Spendwell.exe');
const step = text => console.log(`\n== ${text}`);

/** Builds the web app and the installer as this version. */
async function build(version) {
  step(`Build ${version}`);
  const original = await readFile('package.json', 'utf8');
  await writeFile('package.json', original.replace(/"version": ".*?"/, `"version": "${version}"`));
  try {
    execSync('npx vite build', { stdio: 'inherit' });
    execSync('node build.cjs', { cwd: 'desktop', stdio: 'inherit', env: { ...process.env, UPDATES_URL: `http://127.0.0.1:${PORT}/` } });
  } finally {
    await writeFile('package.json', original);
  }
  await cp('desktop/release', path.join(FEED, version), { recursive: true, filter: file => !file.includes('win-unpacked') });
}

let offered = null;
const server = createServer((request, response) => {
  const file = path.join(FEED, offered ?? 'none', decodeURIComponent(new URL(request.url, 'http://x').pathname));
  console.log('asked for', request.url);
  if (!existsSync(file)) return response.writeHead(404).end();
  createReadStream(file).pipe(response);
});

const installedVersion = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${APP}').VersionInfo.ProductVersion`]).toString().trim();
const isRunning = () => execSync('tasklist /FI "IMAGENAME eq Spendwell.exe" /NH').toString().includes('Spendwell.exe');

async function start() {
  spawn(APP, ['--remote-debugging-port=9222'], { detached: true, stdio: 'inherit' }).unref();
  let browser;
  await expect(async () => { browser = await chromium.connectOverCDP('http://127.0.0.1:9222'); }).toPass({ timeout: 60_000 });
  const context = browser.contexts()[0];
  await expect.poll(() => context.pages().length, { timeout: 30_000 }).toBeGreaterThan(0);
  return context.pages()[0];
}
async function updated(version) {
  await expect.poll(installedVersion, { timeout: 180_000, intervals: [2000] }).toMatch(new RegExp(`^${version.replaceAll('.', '\\.')}`));
  console.log(`Now ${installedVersion()}`);
}
function stop() {
  try { execSync('taskkill /IM Spendwell.exe /F /T', { stdio: 'ignore' }); } catch { /* Already closed. */ }
}
const entry = page => page.locator('.ledger').getByText('Coffee').first();

await mkdir(FEED, { recursive: true });
for (const version of ['0.0.1', '0.0.2', '0.0.3']) await build(version);
server.listen(PORT);

step('Install 0.0.1 and log something');
execFileSync(path.join(FEED, '0.0.1', 'Spendwell-Setup-0.0.1.exe'), ['/S']);
await expect.poll(() => existsSync(APP), { timeout: 60_000 }).toBe(true);
await updated('0.0.1');
offered = '0.0.2';
let page = await start();
await page.getByRole('button', { name: 'Just start logging' }).click({ timeout: 60_000 });
await page.getByLabel('What did you spend?').fill('coffee 180 cash');
await page.getByRole('button', { name: /^Log ₹/ }).click();
await expect(entry(page)).toBeVisible({ timeout: 15_000 });

step('Update to 0.0.2 from the message');
await expect(page.getByText('Spendwell 0.0.2 is available')).toBeVisible({ timeout: 120_000 });
await page.waitForTimeout(3000);
await page.locator('.update-snackbar').getByRole('button', { name: 'Update' }).click();
await updated('0.0.2');
await expect.poll(isRunning, { timeout: 60_000 }).toBe(true);
console.log('It opened again by itself');
await new Promise(done => setTimeout(done, 5000));
stop();

step('Check the entry, then update to 0.0.3 by closing the app');
offered = '0.0.3';
page = await start();
await expect(entry(page)).toBeVisible({ timeout: 60_000 });
await expect(page.getByText('Spendwell 0.0.3 is available')).toBeVisible({ timeout: 120_000 });
await page.evaluate(() => window.close());
await updated('0.0.3');

step('Check the entry once more');
offered = null;
await expect.poll(isRunning, { timeout: 60_000 }).toBe(false);
page = await start();
await expect(entry(page)).toBeVisible({ timeout: 60_000 });
stop();
console.log('\nBoth updates worked and kept the entry.');
process.exit(0);
