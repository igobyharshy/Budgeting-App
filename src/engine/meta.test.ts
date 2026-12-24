import { expect, test } from 'vitest';

import { guessMeta, idToTime, readMeta, timeToId, writeMeta } from './meta';

test('time survives the round trip and ignores other ids', () => {
  expect(idToTime(timeToId('23:59'))).toBe('23:59');
  expect(idToTime('FITID-20261224')).toBeNull();
  expect(idToTime(null)).toBeNull();
  expect(idToTime(timeToId(null))).toBeNull();
});

test('account details sit beside the note the user wrote', () => {
  const meta = { type: 'credit' as const, bank: 'SBI', aliases: ['sbi card'] };
  const note = writeMeta('Bill due on the 5th', meta);
  expect(note).toContain('Bill due on the 5th');
  expect(readMeta(note, 'SBI Credit Card')).toEqual(meta);
  const twice = writeMeta(note, { ...meta, aliases: [] });
  expect(twice.match(/quicklog/g)).toHaveLength(1);
});

test('accounts made in Actual get a sensible guess', () => {
  expect(guessMeta('HDFC Credit Card')).toMatchObject({ type: 'credit', bank: 'HDFC' });
  expect(guessMeta('State Bank savings')).toMatchObject({ type: 'bank', bank: 'SBI' });
  expect(guessMeta('Cash')).toMatchObject({ type: 'cash' });
  expect(readMeta('quicklog {broken', 'Cash').type).toBe('cash');
});
