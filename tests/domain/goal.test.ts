import { describe, expect, test } from 'vitest';
import type { ForecastRow } from '../../src/domain/forecast';
import { evaluateGoal } from '../../src/domain/goal';

const row = (month: string, kind: ForecastRow['kind'], balance: number): ForecastRow => ({
  month, kind, balance, income: 0, spending: 0, plannedPayments: [], periodStart: false,
});
const rows = [row('2026-12', 'current', 90000), row('2027-01', 'plan', 50000), row('2027-02', 'plan', 90000)];

describe('evaluateGoal', () => {
  test('short', () => {
    expect(evaluateGoal({ month: '2027-02', targetBalance: 100000 }, rows, '2026-12-10'))
      .toEqual({ status: 'short', shortfall: 10000, perMonth: 3334 });
  });
  test('ahead', () => {
    expect(evaluateGoal({ month: '2027-02', targetBalance: 80000 }, rows, '2026-12-10'))
      .toEqual({ status: 'ahead', surplus: 10000 });
  });
  test('exactly met is ahead with 0 surplus', () => {
    expect(evaluateGoal({ month: '2027-02', targetBalance: 90000 }, rows, '2026-12-10'))
      .toEqual({ status: 'ahead', surplus: 0 });
  });
  test('out of range: beyond rows or before current month', () => {
    expect(evaluateGoal({ month: '2031-01', targetBalance: 1 }, rows, '2026-12-10')).toEqual({ status: 'out-of-range' });
    expect(evaluateGoal({ month: '2026-11', targetBalance: 1 }, rows, '2026-12-10')).toEqual({ status: 'out-of-range' });
  });
});
