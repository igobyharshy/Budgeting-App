import { expect, test } from '@playwright/test';

import { assign, category, go, log, open, ready, rows, setUp } from './app';

test('setup leads to a budget where every rupee gets a job', async ({ page }) => {
  await setUp(page);
  await assign(page, { Rent: '20000', Groceries: '9000', 'Emergency fund': '20,000' });
  await expect(ready(page)).toContainText('Every rupee has a job');
  await expect(category(page, 'Rent')).toContainText('₹20,000');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(ready(page)).toContainText('₹49,000');
});

test('spending more than there is shows, and is covered from another category', async ({ page }) => {
  await setUp(page);
  await assign(page, { 'Eating out': '500', Groceries: '2000' });
  await go(page, 'Log');
  await page.getByLabel('What did you spend?').fill('dinner 700 cash');
  await expect(page.getByText('This puts Eating out ₹200 over.')).toBeVisible();
  await page.getByRole('button', { name: 'Save ₹700' }).click();
  await page.getByRole('button', { name: /Eating out is ₹200 over/ }).click();
  await page.getByRole('button', { name: 'Cover it' }).click();
  await page.getByRole('dialog').getByRole('radio', { name: /Groceries/ }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Cover ₹200' }).click();
  await expect(page.getByText('Moved ₹200 from Groceries to Eating out.')).toBeVisible();
  await go(page, 'Log').catch(() => page.goBack());
  await expect(page.getByText(/is ₹200 over/)).toHaveCount(0);
});

test('a target says what is missing and fills in one tap', async ({ page }) => {
  await setUp(page);
  await category(page, 'Groceries').getByRole('link').click();
  await page.getByRole('button', { name: /Set a target/ }).click();
  await page.getByLabel('Amount', { exact: true }).fill('6000');
  await page.getByRole('button', { name: 'Save target' }).click();
  await page.getByRole('button', { name: 'Add ₹6,000 to reach the target' }).click();
  await expect(page.locator('.split-detail')).toContainText('Funded');
  await page.getByRole('button', { name: 'Back to budget' }).click();
  await expect(ready(page)).toContainText('₹43,000');
});

test('money kept for next month is there next month', async ({ page }) => {
  await setUp(page);
  await ready(page).getByRole('button', { name: /^Keep for/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(ready(page)).toContainText('₹0');
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(ready(page)).toContainText('₹49,000');
});

test('categories can be added, renamed, hidden and deleted', async ({ page }) => {
  await setUp(page);
  await page.getByRole('button', { name: 'Edit categories' }).click();
  await page.getByRole('button', { name: 'Add to Wants' }).click();
  await page.getByLabel('Name').fill('Coffee');
  await page.getByRole('radio', { name: 'Coffee cup' }).check();
  await page.getByRole('button', { name: 'Add category' }).click();
  await page.getByRole('button', { name: 'Move Coffee up' }).click();
  await page.getByRole('button', { name: 'Edit Coffee' }).click();
  await page.getByLabel('Name').fill('Cafes');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Cafes' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await expect(page.getByRole('button', { name: 'Edit Cafes' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(category(page, 'Cafes')).toHaveCount(0);
});

test('someone who only logs is not told off for having no plan', async ({ page }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await expect(page.getByText(/over/)).toHaveCount(0);
  await go(page, 'Budget');
  await expect(category(page, 'Eating out')).toContainText('nothing assigned');
  await expect(page.locator('.available-over')).toHaveCount(0);
});

test('a bill sets money aside, and typing its name pays it', async ({ page }) => {
  await setUp(page);
  await go(page, 'Bills');
  await page.getByRole('button', { name: 'Add a bill' }).last().click();
  await page.getByLabel('Name').fill('Netflix');
  await page.getByLabel('Amount', { exact: true }).fill('499');
  await page.getByLabel('Category').selectOption({ label: 'Entertainment' });
  await expect(page.getByRole('switch', { name: /Set money aside/ })).toBeChecked();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.bill-row')).toContainText('Due today');
  await go(page, 'Budget');
  await expect(category(page, 'Entertainment')).toContainText('Needs ₹499 more');

  await go(page, 'Log');
  await expect(page.getByRole('button', { name: /Netflix, ₹499\. Due today/ })).toHaveCount(0);
  await log(page, 'netflix 499 HDFC savings');
  await expect(page.getByText(/Netflix is paid\./)).toBeVisible();
  await go(page, 'Bills');
  await expect(page.locator('.bill-row')).not.toContainText('Due today');
});

test('paying and undoing a bill', async ({ page }) => {
  await setUp(page);
  await go(page, 'Bills');
  await page.getByRole('button', { name: 'Add a bill' }).last().click();
  await page.getByLabel('Name').fill('Rent');
  await page.getByLabel('Amount', { exact: true }).fill('18000');
  await page.getByLabel('Category').selectOption({ label: 'Rent' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.bill-row').click();
  await page.getByRole('button', { name: 'Log as paid' }).click();
  await expect(page.locator('.bill-row')).not.toContainText('Due today');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.bill-row')).toContainText('Due today');
});

test('an account is checked against the bank, closed and opened again', async ({ page }) => {
  await setUp(page);
  await go(page, 'Accounts');
  await expect(page.getByRole('region', { name: 'Net worth' })).toContainText('₹49,000');
  await page.getByRole('link', { name: /HDFC Savings/ }).click();
  await page.getByRole('button', { name: 'Check the balance' }).click();
  await page.getByLabel('Real balance').fill('0');
  await expect(page.getByText(/₹50,000 less than here/)).toBeVisible();
  await page.getByRole('button', { name: 'Adjust' }).click();
  await expect(rows(page)).toContainText('Matches your real balance');
  await page.getByRole('button', { name: 'Edit account' }).click();
  await page.getByRole('button', { name: 'Close account' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close account' }).last().click();
  await page.getByRole('link', { name: /HDFC Savings/ }).click();
  await page.getByRole('button', { name: 'Open again' }).click();
  await expect(page.getByRole('button', { name: 'Check the balance' })).toBeVisible();
});

test('insights add up to what was logged', async ({ page }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await expect(rows(page)).toHaveCount(1);
  await log(page, 'auto 20 cash');
  await expect(rows(page)).toHaveCount(2);
  await go(page, 'Insights');
  await expect(page.locator('.spend-card')).toContainText('₹200');
  await expect(page.locator('.spend-list')).toContainText('90%');
  await page.getByText('Show as a table').first().click();
  await expect(page.getByRole('table')).toContainText('₹200');
});

test('the back button goes back through the pages', async ({ page }) => {
  await setUp(page);
  await category(page, 'Rent').getByRole('link').click();
  await expect(page.locator('.split-detail')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.split-detail')).toHaveCount(0);
  await expect(ready(page)).toBeVisible();
});
