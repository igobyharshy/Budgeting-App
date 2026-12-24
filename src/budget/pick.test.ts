import { expect, test } from 'vitest';

import type { Category } from '../engine/types';
import { pickCategory } from './pick';

const c = (id: string, name = id, over: Partial<Category> = {}): Category => ({ id, name, groupId: 'g', hidden: false, key: null, icon: '', hue: 0, ...over });
const all = ['Eating out', 'Bills', 'Transport', 'Shopping', 'Other'].map(name => c(`id-${name}`, name));

test('a built-in name finds the category, also after a rename', () => {
  expect(pickCategory('Eating out', 'burger', all)).toBe('id-Eating out');
  expect(pickCategory('Eating out', 'burger', [c('x', 'Food', { key: 'Eating out' })])).toBe('x');
  expect(pickCategory('Groceries', 'milk', all)).toBeNull();
});
test('the category from last time wins, unless it is gone or hidden', () => {
  expect(pickCategory('id-Other', 'burger', all)).toBe('id-Other');
  expect(pickCategory('deleted-id', 'burger', all)).toBeNull();
  expect(pickCategory('h', 'burger', [c('h', 'Hidden one', { hidden: true })])).toBeNull();
});
test('the user’s own category names win over built-in ones', () => {
  const own = [...all, c('coffee', 'Coffee'), c('cats', 'Cats')];
  expect(pickCategory('Eating out', 'Coffee with Ravi', own)).toBe('coffee');
  expect(pickCategory(null, 'cat litter', own)).toBe('cats');
  // Only whole words: "category" is not a cat.
  expect(pickCategory(null, 'category theory', own)).toBeNull();
});
test('rent goes to Rent when there is one, else to Bills', () => {
  expect(pickCategory('Bills', 'Rent', all)).toBe('id-Bills');
  expect(pickCategory('Bills', 'Rent for December', [...all, c('id-Rent', 'Rent')])).toBe('id-Rent');
  expect(pickCategory('Transport', 'Flight to Goa', [...all, c('id-Travel', 'Travel')])).toBe('id-Travel');
});
