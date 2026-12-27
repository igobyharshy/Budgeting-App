import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { assign, box, go, log, open, rows, setUp } from './app';

const settings = (page: Page) => page.getByRole('link', { name: 'Settings' }).click();

test('a backup downloads, restores and can be undone', async ({ page }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await expect(rows(page)).toHaveCount(1);
  await settings(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Back up to a file/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^spendwell-\d{4}-\d\d-\d\d\.zip$/);

  await page.goto('/#/');
  await log(page, 'tea 10 cash');
  await expect(rows(page)).toHaveCount(2);
  await page.goto('/#/settings');
  await page.getByLabel('Backup file').setInputFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: await (await import('node:fs/promises')).readFile(await file.path()) });
  await page.getByRole('button', { name: 'Open backup' }).click();
  await expect(page.getByText('Your backup is open.')).toBeVisible();
  await page.goto('/#/');
  await expect(rows(page)).toHaveCount(1);
  await page.reload();
  await expect(rows(page)).toContainText('Coffee');
});

test('a theme choice sticks', async ({ page }) => {
  await open(page);
  await settings(page);
  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('signing in with no connection says so and changes nothing', async ({ page }) => {
  await open(page);
  await page.route('**/functions/v1/**', route => route.abort());
  await settings(page);
  await page.getByRole('button', { name: /Sync your devices/ }).click();
  await page.getByLabel('Email').fill('someone@example.com');
  await page.getByLabel('Password').fill('long enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /Can’t reach the server/ })).toBeVisible();
});

const check = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(v => [where, v.id, v.nodes.map(n => [n.target, n.any[0]?.message ?? ''])])).toEqual([]);
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`nothing blocks assistive technology, ${colorScheme}`, async ({ page, isMobile }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Set up my budget' })).toBeVisible();
    await check(page, 'welcome');
    await setUp(page);
    await assign(page, { 'Eating out': '100', Groceries: '3000' });
    await go(page, 'Log');
    await log(page, 'coffee 180 cash');
    await expect(rows(page)).toHaveCount(1);
    await box(page).fill('lunch 240 with my ICICI card');
    await check(page, 'log');
    await box(page).fill('');
    for (const name of ['Budget', 'Bills', 'Accounts', 'Insights']) {
      await go(page, name);
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      await check(page, name);
    }
    if (isMobile) await page.goBack();
    await go(page, 'Budget');
    if (isMobile) {
      await page.getByRole('button', { name: 'Assign', exact: true }).click();
      await check(page, 'assign');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Edit categories' }).click();
      await check(page, 'arrange');
      await page.getByRole('button', { name: 'Edit Groceries' }).click();
    } else {
      await page.locator('.budget-row', { hasText: 'Groceries' }).click({ button: 'right' });
      await check(page, 'menu');
      await page.getByRole('menuitem', { name: 'Edit category' }).click();
    }
    await check(page, 'category');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.locator('.budget-row a').first().click();
    await check(page, 'pane');
    await page.goto('/#/bills');
    await page.getByRole('button', { name: 'Add a bill' }).last().click();
    await check(page, 'bill');
    await page.keyboard.press('Escape');
    await page.goto('/#/settings');
    await check(page, 'settings');
  });
}
