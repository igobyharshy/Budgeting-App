// The Windows and Android apps tell the page about updates. Here a stand-in does.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { UpdateView } from '../src/ui/updater';
import { open } from './app';

const READY: UpdateView = {
  kind: 'installed', automatic: true, status: 'ready', latest: { version: '9.1.0', size: 100e6 }, progress: 1, isQuiet: false, error: null, checkedAt: Date.now(),
};

async function openWith(page: Page, view: UpdateView) {
  await page.addInitScript(first => {
    let now = first;
    let tell = (_view: UpdateView) => {};
    const asked: unknown[] = [];
    Object.assign(window, {
      asked,
      setUpdate: (change: Partial<UpdateView>) => tell((now = { ...now, ...change })),
      desktopUpdates: {
        ask: async (name: string, value?: boolean) => {
          if (name === 'view') return now;
          asked.push(value === undefined ? name : [name, value]);
        },
        onChange: (listener: typeof tell) => { tell = listener; },
      },
    });
  }, view);
  await open(page);
}
const change = (page: Page, view: Partial<UpdateView>) => page.evaluate(v => (window as unknown as { setUpdate: (v: Partial<UpdateView>) => void }).setUpdate(v), view);
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: unknown[] }).asked);
const message = (page: Page) => page.locator('.update-snackbar');
const openSettings = (page: Page) => page.getByRole('link', { name: /^Settings/ }).click();

test('an update is offered, installs, and says how it went', async ({ page }) => {
  await openWith(page, READY);
  await expect(message(page)).toContainText('Spendwell 9.1.0 is available');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await message(page).getByRole('button', { name: 'Update' }).click();
  expect(await asked(page)).toEqual(['update']);
  await change(page, { status: 'downloading', progress: 0.4 });
  await expect(message(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  await expect(message(page)).toContainText('40 of 100 MB');
  await change(page, { status: 'failed', error: { title: 'Download stopped', hint: 'Check your connection' } });
  await expect(message(page)).toContainText('Download stopped');
  await expect(message(page).getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('closing the message leaves the update one tap away, and a newer one asks again', async ({ page, isMobile }) => {
  await openWith(page, READY);
  await message(page).getByRole('button', { name: 'Later' }).click();
  await expect(message(page)).toBeHidden();
  await (isMobile ? page.getByRole('button', { name: /9.1.0 is available/ }) : page.getByRole('navigation').getByRole('button', { name: 'Update' })).click();
  expect(await asked(page)).toEqual(['update']);
  await change(page, { latest: { version: '9.2.0', size: 100e6 } });
  await expect(message(page)).toContainText('9.2.0');
});

test('Android’s question is explained before it opens', async ({ page }) => {
  await openWith(page, { ...READY, kind: 'android', needsPermission: true });
  await message(page).getByRole('button', { name: 'Update' }).click();
  await expect(page.getByRole('dialog')).toContainText('Allow from this source');
  expect(await asked(page)).toEqual([]);
  await page.getByRole('button', { name: 'Open Android settings' }).click();
  expect(await asked(page)).toEqual(['update']);
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('the first start of a new version says so once', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.getItem('x') ?? (localStorage.setItem('last-version', '0.9.0'), sessionStorage.setItem('x', '1')));
  await openWith(page, { ...READY, status: 'idle', latest: null });
  await expect(page.getByText(/^Updated to Spendwell/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page.getByText(/^Updated to Spendwell/)).toBeHidden();
});

test('an automatic download stays quiet until it is ready', async ({ page }) => {
  await openWith(page, { ...READY, status: 'downloading', progress: 0.2, isQuiet: true });
  await expect(message(page)).toBeHidden();
  await change(page, { status: 'ready', isQuiet: false });
  await expect(message(page)).toBeVisible();
});

test('settings check for updates and turn automatic updates off', async ({ page }) => {
  await openWith(page, { ...READY, status: 'idle', latest: null });
  await openSettings(page);
  await page.getByRole('button', { name: /Up to date/ }).click();
  await page.getByRole('switch', { name: /Update automatically/ }).click();
  expect(await asked(page)).toEqual(['check', ['setAutomatic', false]]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('the web app says nothing about updates', async ({ page }) => {
  await open(page);
  await openSettings(page);
  await expect(page.getByRole('heading', { name: 'About' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Updates' })).toBeHidden();
});
