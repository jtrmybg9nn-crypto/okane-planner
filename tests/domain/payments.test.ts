import { describe, expect, test } from 'vitest';
import type { PlannedExpense, Txn } from '../../src/domain/types';
import { matchPayments, suggestOccurrence } from '../../src/domain/payments';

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
    const m = matchPayments(once('2027-01-15'), [pay('a', '2026-12-10', 30000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 30000]]);
  });
  test('a payment one month late still covers its occurrence', () => {
    const m = matchPayments(once('2027-01-15'), [pay('a', '2027-02-02', 30000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 30000]]);
  });
  test('two recurring occurrences, one payment: only the nearest is covered', () => {
    const pe = monthly('2027-01-10', 1);
    const m = matchPayments(pe, [pay('a', '2027-02-08')], '2026-12-01');
    expect([...m]).toEqual([['2027-02', 10000]]);
  });
  test('ties go to the earlier occurrence', () => {
    const pe = monthly('2027-01-10', 2); // due 01, 03, 05
    const m = matchPayments(pe, [pay('a', '2027-02-08')], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 10000]]);
  });
  test('payments are matched in date order, each to a distinct occurrence', () => {
    const pe = monthly('2027-01-10', 1);
    const m = matchPayments(pe, [pay('b', '2027-01-12'), pay('a', '2027-01-11')], '2026-12-01');
    expect([...m].sort()).toEqual([['2027-01', 10000], ['2027-02', 10000]]);
  });
  test('other expenses payments are ignored; an extra payment still adds to the covered occurrence (R32)', () => {
    const m = matchPayments(once('2027-01-15'), [pay('x', '2027-01-01', 5, 'other'), pay('a', '2027-01-02', 30000), pay('b', '2027-01-03', 7)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 30007]]);
  });
  test('horizon covers a payment month later than lastMonth', () => {
    const pe = monthly('2027-01-10', 1);
    const m = matchPayments(pe, [pay('a', '2027-06-01')], '2026-12-01');
    expect([...m]).toEqual([['2027-06', 10000]]);
  });

  const monthly8 = (): PlannedExpense => ({ ...monthly('2027-01-27', 1), amount: 8000 });
  test('a. split payment, monthly: covers one occurrence only', () => {
    const m = matchPayments(monthly8(), [pay('a', '2027-01-27', 5000), pay('b', '2027-01-27', 3000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 8000]]);
  });
  test('b. split payment, one-time', () => {
    const m = matchPayments({ ...once('2027-01-15'), amount: 30000 }, [pay('a', '2027-01-10', 20000), pay('b', '2027-01-11', 10000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 30000]]);
  });
  test('c. partial payment stays partial', () => {
    const m = matchPayments(monthly8(), [pay('a', '2027-01-27', 5000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 5000]]);
  });
  test('d. no occurrence before the start month (N2)', () => {
    const pe: PlannedExpense = { ...monthly('2026-10-27', 1), amount: 8000 };
    const m = matchPayments(pe, [pay('a', '2026-12-27', 8000), pay('b', '2026-12-30', 8000)], '2026-12-01');
    expect([...m].sort()).toEqual([['2026-12', 8000], ['2027-01', 8000]]);
  });
  test('e. paid days before the due date belongs to the nearer occurrence by days', () => {
    const pe: PlannedExpense = { ...monthly('2026-12-01', 1), amount: 3000 };
    const m = matchPayments(pe, [pay('a', '2026-12-28', 3000)], '2026-12-10');
    expect([...m]).toEqual([['2027-01', 3000]]);
  });
  test('f. the same result whatever the caller (N3)', () => {
    const pe: PlannedExpense = { ...monthly('2026-12-25', 1), amount: 5000 };
    const m = matchPayments(pe, [pay('a', '2027-01-25', 5000), pay('b', '2027-02-25', 5000), pay('c', '2027-02-27', 5000)], '2026-12-01');
    expect([...m].map(([k]) => k).sort()).toEqual(['2027-01', '2027-02', '2027-03']);
  });
  test('g. a far early payment still matches', () => {
    const m = matchPayments(once('2028-12-15'), [pay('a', '2026-12-10', 30000)], '2026-12-01');
    expect([...m]).toEqual([['2028-12', 30000]]);
  });
  test('h. overpayment in the due month adds to that month', () => {
    const m = matchPayments(once('2027-01-15'), [pay('a', '2027-01-16', 30000), pay('b', '2027-01-17', 20000), pay('c', '2027-01-18', 5000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 55000]]);
  });
  test('N6: a late payment stays with its own month', () => {
    const pe: PlannedExpense = { ...monthly('2027-01-05', 1), amount: 8000 };
    const m = matchPayments(pe, [pay('a', '2027-01-22', 8000), pay('b', '2027-02-05', 8000), pay('c', '2027-03-05', 8000)], '2026-12-10');
    expect([...m].map(([k]) => k).sort()).toEqual(['2027-01', '2027-02', '2027-03']);
  });
  test('due on the 1st, charged on the 27th', () => {
    const pe: PlannedExpense = { ...monthly('2027-01-01', 1), amount: 8000 };
    const m = matchPayments(pe, [pay('a', '2027-01-27', 8000), pay('b', '2027-02-27', 8000)], '2026-12-01');
    expect([...m].map(([k]) => k).sort()).toEqual(['2027-01', '2027-02']);
  });
  test('N7: a payment with no occurrence in its own month stays unmatched (archived expense)', () => {
    const pe: PlannedExpense = { ...monthly('2027-01-27', 2), amount: 8000, archivedFrom: '2027-03' };
    const m = matchPayments(pe, [pay('a', '2027-01-27', 8000), pay('b', '2027-03-27', 8000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 8000]]);
  });
  test('N8: a real tie goes to the earlier occurrence', () => {
    const pe: PlannedExpense = { ...monthly('2027-01-31', 1), amount: 8000 };
    // 02-14 is 14 days from 01-31 and from 02-28; neither is due in the payment month on or before it
    const m = matchPayments(pe, [pay('a', '2027-02-14', 8000)], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 8000]]);
  });
});

describe('explicit forMonth (R34)', () => {
  const bill = (): PlannedExpense => ({ ...monthly('2027-01-01', 1), amount: 8000 });
  const forM = (id: string, date: string, forMonth: string, amount = 8000): Txn => ({ ...pay(id, date, amount), forMonth });

  test('N9: paid on the 28th for the next bill, one record missing: no chain', () => {
    const t = [
      forM('a', '2026-12-28', '2027-01'), forM('b', '2027-01-28', '2027-02'),
      forM('d', '2027-03-28', '2027-04'), forM('e', '2027-04-28', '2027-05'),
    ];
    const m = matchPayments(bill(), t, '2026-12-01');
    expect([...m].map(([k]) => k).sort()).toEqual(['2027-01', '2027-02', '2027-04', '2027-05']);
  });
  test('raising the amount does not move past payments that carry forMonth', () => {
    const pe = { ...bill(), amount: 10000 };
    const m = matchPayments(pe, [forM('a', '2026-12-28', '2027-01'), forM('b', '2027-01-28', '2027-02')], '2026-12-01');
    expect([...m].sort()).toEqual([['2027-01', 8000], ['2027-02', 8000]]);
  });
  test('explicit beats the heuristic, even when that month is already covered', () => {
    const m = matchPayments(bill(), [forM('a', '2027-01-05', '2027-01'), forM('b', '2027-01-28', '2027-01')], '2026-12-01');
    expect([...m]).toEqual([['2027-01', 16000]]);
  });
  test('explicit payments are processed first, so their coverage counts for the others', () => {
    const t = [pay('a', '2027-01-03', 8000), forM('z', '2027-01-04', '2027-01')];
    const m = matchPayments(bill(), t, '2026-12-01');
    expect([...m].sort()).toEqual([['2027-01', 8000], ['2027-02', 8000]]);
  });
  test('a forMonth that is not an occurrence falls back to the R33 guess', () => {
    const t: Txn[] = [{ ...pay('a', '2027-01-05', 8000), forMonth: '2020-01' }];
    expect([...matchPayments(bill(), t, '2026-12-01')]).toEqual([['2027-01', 8000]]);
  });
  test('the horizon reaches a far forMonth', () => {
    const t: Txn[] = [{ ...pay('a', '2027-01-05', 8000), forMonth: '2029-06' }];
    expect([...matchPayments(bill(), t, '2026-12-01')]).toEqual([['2029-06', 8000]]);
  });
});

describe('suggestOccurrence (R34)', () => {
  const bill = (first: string): PlannedExpense => ({ ...monthly(first, 1), amount: 8000 });
  test('28th payment for a bill due on the 1st, December covered: suggests January', () => {
    const t = [pay('a', '2026-12-05', 8000)];
    expect(suggestOccurrence(bill('2026-12-01'), t, '2026-12-01', '2026-12-28')).toBe('2027-01');
  });
  test('a late payment on 01-22 for a bill due 01-05 suggests January', () => {
    expect(suggestOccurrence(bill('2027-01-05'), [], '2026-12-10', '2027-01-22')).toBe('2027-01');
  });
  test('an expense with no occurrence suggests nothing', () => {
    expect(suggestOccurrence({ ...once('2027-01-15'), archivedFrom: '2026-12' }, [], '2026-12-01', '2026-12-10')).toBeUndefined();
  });
});
