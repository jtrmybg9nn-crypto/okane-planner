import { describe, expect, test } from 'vitest';
import type { PlannedExpense, Txn } from '../../src/domain/types';
import { matchPayments } from '../../src/domain/payments';

const once = (due: string): PlannedExpense => ({
  id: 'pe', name: '定期券', amount: 30000, schedule: { type: 'once', dueDate: due }, fund: [],
});
const monthly = (first: string, interval: number): PlannedExpense => ({
  id: 'pe', name: '保険', amount: 10000, schedule: { type: 'recurring', intervalMonths: interval, firstDueDate: first }, fund: [],
});
const pay = (id: string, date: string, amount = 10000, pe = 'pe'): Txn => ({
  id, date, kind: 'expense', amount, plannedExpenseId: pe, method: 'cash', source: 'manual',
});

describe('matchPayments (R24)', () => {
  test('a payment before the due month covers that occurrence', () => {
    const m = matchPayments(once('2027-01-15'), [pay('a', '2026-12-10', 30000)], '2027-03');
    expect([...m]).toEqual([['2027-01', 30000]]);
  });
  test('a payment one month late still covers its occurrence', () => {
    const m = matchPayments(once('2027-01-15'), [pay('a', '2027-02-02', 30000)], '2027-03');
    expect([...m]).toEqual([['2027-01', 30000]]);
  });
  test('two recurring occurrences, one payment: only the nearest is covered', () => {
    const pe = monthly('2027-01-10', 1);
    const m = matchPayments(pe, [pay('a', '2027-02-08')], '2027-03');
    expect([...m]).toEqual([['2027-02', 10000]]);
  });
  test('ties go to the earlier occurrence', () => {
    const pe = monthly('2027-01-10', 2); // due 01, 03, 05
    const m = matchPayments(pe, [pay('a', '2027-02-08')], '2027-05');
    expect([...m]).toEqual([['2027-01', 10000]]);
  });
  test('payments are matched in date order, each to a distinct occurrence', () => {
    const pe = monthly('2027-01-10', 1);
    const m = matchPayments(pe, [pay('b', '2027-01-12'), pay('a', '2027-01-11')], '2027-03');
    expect([...m].sort()).toEqual([['2027-01', 10000], ['2027-02', 10000]]);
  });
  test('other expenses payments are ignored; extra payments are dropped', () => {
    const m = matchPayments(once('2027-01-15'), [pay('x', '2027-01-01', 5, 'other'), pay('a', '2027-01-02', 30000), pay('b', '2027-01-03', 7)], '2027-03');
    expect([...m]).toEqual([['2027-01', 30000]]);
  });
  test('horizon covers a payment month later than lastMonth', () => {
    const pe = monthly('2027-01-10', 1);
    const m = matchPayments(pe, [pay('a', '2027-06-01')], '2027-02');
    expect([...m]).toEqual([['2027-06', 10000]]);
  });
});
