import { describe, expect, test } from 'vitest';
import type { Txn } from '../../src/domain/types';
import { defaultSettings } from '../../src/domain/defaults';
import { allowanceReceived, balanceAtEndOf, currentBalance, isAllowanceMonth } from '../../src/domain/balance';

const settings = defaultSettings(50000, '2026-12-01', '2026-12-25');
const txn = (p: Partial<Txn>): Txn => ({
  id: 't', date: '2026-12-03', kind: 'expense', amount: 0, method: 'cash', source: 'manual', ...p,
});
const txns: Txn[] = [
  txn({ id: 'a', date: '2026-11-30', amount: 999 }),
  txn({ id: 'b', date: '2026-12-03', amount: 650, categoryId: 'food' }),
  txn({ id: 'c', date: '2026-12-25', kind: 'income', amount: 80000, source: 'allowance' }),
  txn({ id: 'd', date: '2027-01-05', amount: 1000 }),
];

describe('balance', () => {
  test('currentBalance ignores txns before the start date', () => {
    expect(currentBalance(settings, [txns[0], txns[1]])).toBe(49350);
  });
  test('currentBalance includes all later txns', () => {
    expect(currentBalance(settings, txns)).toBe(49350 + 80000 - 1000);
  });
  test('balanceAtEndOf stops at month end', () => {
    expect(balanceAtEndOf(settings, txns, '2026-12')).toBe(49350 + 80000);
    expect(balanceAtEndOf(settings, txns, '2027-01')).toBe(49350 + 80000 - 1000);
  });
  test('balanceAtEndOf before start month is the start balance', () => {
    expect(balanceAtEndOf(settings, txns, '2026-11')).toBe(50000);
  });
  test('allowanceReceived', () => {
    expect(allowanceReceived(txns, '2026-12')).toBe(true);
    expect(allowanceReceived(txns, '2027-01')).toBe(false);
    expect(allowanceReceived([txn({ kind: 'income', amount: 5, source: 'manual' })], '2026-12')).toBe(false);
  });
  test('isAllowanceMonth', () => {
    expect(isAllowanceMonth(settings.income, '2026-12')).toBe(true);
    expect(isAllowanceMonth(settings.income, '2027-01')).toBe(false);
    expect(isAllowanceMonth(settings.income, '2027-02')).toBe(true);
    expect(isAllowanceMonth(settings.income, '2027-03')).toBe(false);
    expect(isAllowanceMonth(settings.income, '2026-10')).toBe(false);
  });
});
