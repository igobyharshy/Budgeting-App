import { expect, test, type Page } from '@playwright/test';

import { assign, category, go, log, open, ready, rows, setUp } from './app';

test('setup leads to a budget where every rupee gets a job', async ({ page, isMobile }) => {
  await setUp(page);
  await assign(page, { Rent: '20000', Groceries: '9000', 'Emergency fund': '20,000' });
  await expect(ready(page)).toContainText('Every rupee has a job');
  await expect(category(page, 'Rent')).toContainText('₹20,000');
  await page.getByRole('button', { name: 'Undo' }).click();
  // A phone assigns them together, a computer one by one.
  await expect(ready(page)).toContainText(isMobile ? '₹49,000' : '₹20,000');
});

test('spending more than there is shows, and is covered from another category', async ({ page }) => {
  await setUp(page);
  await assign(page, { 'Eating out': '500', Groceries: '2000' });
  await go(page, 'Log');
  await page.getByLabel('What did you spend?').fill('dinner 700 cash');
  await expect(page.getByText('This puts Eating out ₹200 over.')).toBeVisible();
  await page.getByRole('button', { name: 'Log ₹700' }).click();
  await page.getByRole('button', { name: /Eating out is ₹200 over/ }).click();
  await page.getByRole('dialog').getByRole('radio', { name: /Groceries/ }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Cover ₹200' }).click();
  await expect(page.getByText('Moved ₹200 from Groceries to Eating out.')).toBeVisible();
  await go(page, 'Log').catch(() => page.goBack());
  await expect(page.getByText(/is ₹200 over/)).toHaveCount(0);
});

test('a target says what is missing and fills in one tap', async ({ page, isMobile }) => {
  await setUp(page);
  await category(page, 'Groceries').getByRole('link').click();
  if (isMobile) await page.getByRole('button', { name: /Set a target/ }).click();
  await page.getByLabel('Target amount').fill('6000');
  if (isMobile) await page.getByRole('button', { name: 'Aim for ₹6,000' }).click();
  else await page.getByLabel('Target amount').blur();
  await page.getByRole('button', { name: 'Add ₹6,000 to reach the target' }).click();
  await expect(page.getByRole('button', { name: /to reach the target/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to budget' }).click();
  await expect(ready(page)).toContainText('₹43,000');
});

test('money kept for next month is there next month', async ({ page }) => {
  await setUp(page);
  await ready(page).getByRole('button', { name: /^Keep for/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Keep ₹49,000' }).click();
  await expect(ready(page)).toContainText('₹0');
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(ready(page)).toContainText('₹49,000');
});

test('categories can be added, renamed, moved and deleted', async ({ page, isMobile }) => {
  await setUp(page);
  if (isMobile) await page.getByRole('button', { name: 'Edit categories' }).click();
  else await page.getByRole('region', { name: 'Wants' }).getByRole('heading').hover();
  await page.getByRole('button', { name: 'Add to Wants' }).click();
  await page.getByLabel('Name').fill('Coffee');
  await page.getByRole('radio', { name: 'Coffee cup' }).check();
  await page.getByRole('button', { name: 'Add category' }).click();
  const names = isMobile ? page.locator('.arrange').filter({ hasText: 'Add to Wants' }).locator('.arrange-row') : page.getByRole('region', { name: 'Wants' }).getByRole('listitem');
  await expect(names.last()).toContainText('Coffee');
  const menu = async (name: string, action: string) => {
    if (isMobile) await page.getByRole('button', { name: `Move ${name}` }).click();
    else await category(page, name).click({ button: 'right' });
    await page.getByRole('menuitem', { name: action }).click();
  };
  const edit = (name: string) => (isMobile ? page.getByRole('button', { name: `Edit ${name}` }).click() : menu(name, 'Edit category'));
  await menu('Coffee', 'Move up');
  await expect(names.last()).not.toContainText('Coffee');
  await edit('Coffee');
  await page.getByLabel('Name').fill('Cafes');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await edit('Cafes');
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await expect(names.filter({ hasText: 'Cafes' })).toHaveCount(0);
  if (isMobile) await page.getByRole('button', { name: 'Done' }).click();
  await expect(category(page, 'Cafes')).toHaveCount(0);
});

test('someone who only logs is not told off for having no plan', async ({ page }) => {
  await open(page);
  await log(page, 'coffee 180 cash');
  await expect(page.getByText(/over/)).toHaveCount(0);
  await go(page, 'Budget');
  await expect(category(page, 'Eating out')).toContainText('₹180');
  await expect(page.locator('.available-over')).toHaveCount(0);
});

/** A monthly bill added after the 28th is due at the end of the month, not today. */
const everyYear = (page: Page) => page.getByLabel('Repeats').selectOption({ label: 'Every year' });

test('a bill sets money aside, and typing its name pays it', async ({ page }) => {
  await setUp(page);
  await go(page, 'Bills');
  await page.getByRole('button', { name: 'Add a bill' }).last().click();
  await page.getByLabel('Name').fill('Netflix');
  await everyYear(page);
  await page.getByLabel('Amount', { exact: true }).fill('499');
  await page.getByLabel('Category').selectOption({ label: 'Entertainment' });
  await expect(page.getByRole('switch', { name: /Set money aside/ })).toBeChecked();
  await page.getByRole('button', { name: 'Add bill', exact: true }).click();
  await expect(page.locator('.bill-row')).toContainText('Due today');
  await go(page, 'Budget');
  await expect(category(page, 'Entertainment')).toContainText('Needs ₹499');

  await go(page, 'Log');
  await expect(page.getByRole('button', { name: /Netflix, ₹499\. Due today/ })).toHaveCount(0);
  await log(page, 'netflix 499 HDFC savings');
  await expect(page.getByText(/Netflix is paid\./)).toBeVisible();
  await go(page, 'Bills');
  await expect(page.locator('.bill-row').first()).not.toContainText('Due today');
  await expect(page.locator('.bill-row')).toHaveCount(2);
});

test('paying and undoing a bill', async ({ page }) => {
  await setUp(page);
  await go(page, 'Bills');
  await page.getByRole('button', { name: 'Add a bill' }).last().click();
  await page.getByLabel('Name').fill('Rent');
  await everyYear(page);
  await page.getByLabel('Amount', { exact: true }).fill('18000');
  await page.getByLabel('Category').selectOption({ label: 'Rent' });
  await page.getByRole('button', { name: 'Add bill', exact: true }).click();
  await page.locator('.bill-row').click();
  await page.getByRole('button', { name: 'Log as paid' }).click();
  await expect(page.locator('.bill-row').first()).not.toContainText('Due today');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.bill-row')).toHaveCount(1);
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
  await page.getByRole('button', { name: 'Set to ₹0' }).click();
  await expect(rows(page)).toContainText('Matches your real balance');
  await page.getByRole('button', { name: /Edit account|Nicknames and closing/ }).click();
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
  await expect(page.locator('.detail')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.detail')).toHaveCount(0);
  await expect(ready(page)).toBeVisible();
});
