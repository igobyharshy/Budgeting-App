import { expect, test } from '@playwright/test';

import type { Page } from '@playwright/test';

import { box, go, log, open, rows, save } from './app';

/** What was spent this month: a line on a phone, the pane beside the list on a computer. */
const spent = (page: Page, isMobile: boolean) => (isMobile ? page.getByRole('link', { name: /spent in/ }) : page.getByRole('region', { name: 'This month' }));
const editor = (page: Page, isMobile: boolean) => (isMobile ? page.getByRole('dialog') : page.getByRole('complementary', { name: 'Edit entry' }));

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

test('several expenses save together and undo together', async ({ page, isMobile }) => {
  await open(page);
  await log(page, 'chai 20, auto 150 and lunch 240 in cash');
  await expect(rows(page)).toHaveCount(3);
  await expect(spent(page, isMobile)).toContainText('₹410');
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
  await page.getByLabel('Category').selectOption({ label: 'Groceries' });
  await page.getByLabel('Date').fill('2026-01-31');
  await page.getByLabel('Time').fill('23:59');
  await page.getByRole('button', { name: 'Log ₹1,185.50' }).click();
  await expect(rows(page)).toContainText(/Coffee.*Groceries.*11:59 pm.*₹1,185.50/);
  await box(page).fill('coffee 180 cash');
  await expect(page.getByLabel('Category').locator('option:checked')).toHaveText('Groceries');
});

test('entries can be edited, deleted and brought back', async ({ page, isMobile }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await rows(page).getByRole('button').click();
  const sheet = editor(page, isMobile);
  await sheet.getByLabel('Amount in rupees').fill('0');
  await sheet.getByLabel('Amount in rupees').press('Enter');
  await expect(sheet.getByText('Enter an amount above zero.')).toBeVisible();
  await sheet.getByLabel('Amount in rupees').fill('190');
  // There is nothing to save by hand.
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(rows(page)).toContainText('₹190');

  await rows(page).getByRole('button').click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await expect(rows(page).filter({ hasText: 'Coffee' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toContainText('₹190');
});

test('moving money does not count as spending', async ({ page, isMobile }) => {
  await open(page);
  await box(page).fill('withdrew 5000 from HDFC');
  await page.getByRole('button', { name: 'Add HDFC Savings' }).click();
  await save(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('HDFC Savings to Cash');
  await expect(spent(page, isMobile)).toContainText('₹0');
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

test('a bank message becomes an entry', async ({ page }) => {
  await open(page);
  await box(page).fill('Rs.450.00 debited from A/c XX1234 on 24-12-26 to SWIGGY via UPI. Ref 635812345678. Not you? Call 18001234 - HDFC Bank');
  await expect(page.getByLabel('Amount in rupees')).toHaveValue('450');
  await expect(page.getByLabel('Category').locator('option:checked')).toHaveText('Eating out');
  await page.getByRole('button', { name: 'Add HDFC Savings' }).click();
  await save(page).click();
  await expect(rows(page)).toContainText('₹450');
});

test('search finds entries by shop, category and account', async ({ page, isMobile }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await log(page, 'auto 80 cash');
  if (isMobile) await page.getByRole('button', { name: 'Search' }).click();
  await page.getByRole('searchbox').fill('eating');
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('searchbox').fill('pizza');
  await expect(page.getByText('Nothing matches “pizza”.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(rows(page)).toHaveCount(2);
});

test('an entry it cannot sort asks for a category', async ({ page }) => {
  await open(page);
  await log(page, 'zorblax 300 cash');
  await page.getByRole('button', { name: /1 entry needs a category/ }).click();
  await page.getByLabel('Category for Zorblax').selectOption({ label: 'Shopping' });
  await expect(rows(page)).toContainText('Shopping');
  await expect(page.getByText(/needs a category/)).toHaveCount(0);
});

test('logging works from every page', async ({ page, isMobile }) => {
  await open(page);
  await go(page, 'Budget');
  await page.getByRole('button', { name: isMobile ? 'Log' : 'New entry', exact: true }).click();
  await log(page.getByRole('dialog'), 'coffee 180 cash');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Logged ₹180.')).toBeVisible();
});
