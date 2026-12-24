import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const box = (page: Page) => page.getByLabel('What did you spend?');
const save = (page: Page) => page.getByRole('button', { name: /^Save (₹|\d)/ });
const rows = (page: Page) => page.locator('.ledger').getByRole('listitem');

async function open(page: Page) {
  await page.goto('/');
  await expect(box(page)).toBeVisible();
}
async function log(page: Page, text: string) {
  await box(page).fill(text);
  await save(page).click();
  await expect(box(page)).toHaveValue('');
}

test('a dictated burger is checked, saved and still there after a reload', async ({ page }) => {
  await open(page);
  await box(page).fill('Hey, I bought a McChicken burger and then it was about ₹556. I paid it using my SBI card.');
  await expect(page.getByLabel('Item')).toHaveValue('McChicken burger');
  await expect(page.getByLabel('Amount in rupees')).toHaveValue('556');
  await expect(save(page)).toBeHidden();

  // Enter must not save while the account is unknown.
  await box(page).press('Enter');
  await expect(page.getByRole('button', { name: 'Add SBI Savings' })).toBeFocused();
  await page.getByRole('button', { name: 'Add SBI Credit Card' }).click();
  await expect(save(page)).toBeFocused();
  await save(page).press('Enter');

  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(/McChicken burger.*Eating out.*SBI Credit Card.*₹556/);
  await expect(rows(page)).toContainText(/\d{1,2}:\d{2} (am|pm)/);
  await page.reload();
  await expect(rows(page)).toContainText('McChicken burger');
});

test('it learns which account a phrase means', async ({ page }) => {
  await open(page);
  await box(page).fill('tea 10 from SBI savings');
  await page.getByRole('button', { name: 'Add SBI Savings' }).click();
  await save(page).click();
  await box(page).fill('tea 10 from SBI credit card');
  await page.getByRole('button', { name: 'Add SBI Credit Card' }).click();
  await save(page).click();

  await box(page).fill('lunch 240 with my SBI card');
  await expect(page.getByText('Which account is “sbi card”?')).toBeVisible();
  await page.getByRole('button', { name: 'SBI Credit Card' }).click();
  await save(page).click();
  await expect(page.getByRole('status').getByText('“sbi card” now means SBI Credit Card')).toBeVisible();

  await box(page).fill('dinner 500 with my SBI card');
  await expect(save(page)).toBeVisible();
  await expect(page.getByLabel('Account', { exact: true }).locator('option:checked')).toHaveText('SBI Credit Card');
});

test('several expenses save together and undo together', async ({ page }) => {
  await open(page);
  await log(page, 'chai 20, auto 150 and lunch 240 in cash');
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole('banner')).toContainText('₹410 spent');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toHaveCount(0);
});

test('a sentence started while the last one saves is kept', async ({ page }) => {
  await open(page);
  await box(page).fill('chai 20 cash');
  await box(page).press('Enter');
  await page.keyboard.type('auto 150 cash');
  await expect(rows(page)).toHaveCount(1);
  await expect(box(page)).toHaveValue('auto 150 cash');
  await expect(page.getByLabel('Amount in rupees')).toHaveValue('150');
});

test('corrections on the card win over the sentence', async ({ page }) => {
  await open(page);
  await box(page).fill('coffee 180 cash');
  await page.getByLabel('Amount in rupees').fill('1,185.50');
  await page.getByLabel('Category').selectOption('Groceries');
  await page.getByLabel('Date').fill('2026-01-31');
  await page.getByLabel('Time').fill('23:59');
  await page.getByRole('button', { name: 'Save ₹1,185.50' }).click();
  await expect(rows(page)).toContainText(/11:59 pm.*Coffee.*Groceries.*₹1,185.50/);
  await box(page).fill('coffee 180 cash');
  await expect(page.getByLabel('Category').locator('option:checked')).toHaveText('Groceries');
});

test('entries can be edited, deleted and brought back', async ({ page }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await rows(page).getByRole('button').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Amount in rupees').fill('0');
  await sheet.getByLabel('Amount in rupees').press('Enter');
  await expect(sheet.getByText('Enter an amount above zero.')).toBeVisible();
  await sheet.getByLabel('Amount in rupees').fill('190');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(rows(page)).toContainText('₹190');

  await rows(page).getByRole('button').click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await expect(rows(page).filter({ hasText: 'Coffee' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toContainText('₹190');
});

test('moving money does not count as spending', async ({ page }) => {
  await open(page);
  await box(page).fill('withdrew 5000 from HDFC');
  await page.getByRole('button', { name: 'Add HDFC Savings' }).click();
  await save(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('HDFC Savings to Cash');
  await expect(page.getByRole('banner')).toContainText('₹0 spent');
});

test('a second tab explains itself instead of breaking', async ({ page, context }) => {
  await open(page);
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByRole('heading', { name: /open in another tab/ })).toBeVisible();
});

test('it opens and saves with no network', async ({ page, context }) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await log(page, 'auto 80 cash');
  await expect(rows(page)).toContainText('Auto');
});

test('a backup downloads and restores', async ({ page }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await page.getByRole('button', { name: 'Accounts' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download a backup' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^kharcha-\d{4}-\d\d-\d\d\.zip$/);

  await page.getByRole('button', { name: 'Close' }).click();
  await log(page, 'tea 10 cash');
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Accounts', exact: true }).click();
  await page.getByLabel('Restore a backup').setInputFiles(await file.path());
  await expect(rows(page)).toHaveCount(1);
  await page.reload();
  await expect(rows(page)).toContainText('Coffee');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`nothing blocks assistive technology, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    await log(page, 'coffee 180 cash');
    await box(page).fill('lunch 240 with my SBI card');
    await expect(page.getByRole('button', { name: 'Add SBI Savings' })).toBeVisible();
    const card = await new AxeBuilder({ page }).analyze();
    expect(card.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
    await page.getByRole('button', { name: 'Accounts', exact: true }).click();
    const sheet = await new AxeBuilder({ page }).analyze();
    expect(sheet.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  });
}
