import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

type Scope = Page | Locator;
export const box = (page: Scope) => page.getByLabel('What did you spend?');
export const save = (page: Scope) => page.getByRole('button', { name: /^Save (₹|\d)/ });
export const rows = (page: Scope) => page.locator('.ledger').getByRole('listitem');

/** Skips setup. */
export async function open(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Just start logging' }).click({ timeout: 15_000 });
  await expect(box(page)).toBeVisible();
}

/** Sets up cash, a bank account and a card, which leaves ₹49,000 to assign. */
export async function setUp(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Set up my budget' }).click({ timeout: 15_000 });
  await page.getByLabel('Cash in your wallet').fill('2,000');
  await page.getByLabel('Bank account or card').fill('HDFC Savings');
  await page.getByLabel('Balance').fill('50000');
  await page.getByRole('button', { name: 'Add another' }).click();
  await page.getByLabel('Bank account or card').fill('SBI Credit Card');
  await page.getByLabel('You owe').fill('3000');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('checkbox', { name: 'Rent' }).check();
  await page.getByRole('button', { name: 'Start with ₹49,000' }).click();
  await expect(ready(page)).toContainText('₹49,000');
}

export const ready = (page: Page) => page.getByRole('region', { name: 'Ready to assign' });
export const go = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
export const category = (page: Page, name: string) => page.locator('.budget-row', { hasText: name });

export async function log(page: Scope, text: string) {
  await box(page).fill(text);
  await save(page).click();
}

export async function assign(page: Page, amounts: Record<string, string>) {
  await ready(page).getByRole('button', { name: 'Assign' }).click();
  const sheet = page.getByRole('dialog');
  for (const [name, amount] of Object.entries(amounts)) await sheet.getByLabel(`Assign to ${name}`).fill(amount);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
}
