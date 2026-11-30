import { describe, expect, test } from 'vitest';
import type { MonthPlan, PlanContext, Txn } from '../../src/domain/types';
import { defaultSettings } from '../../src/domain/defaults';
import { fiscalMonths } from '../../src/domain/month';
import {
  adjustmentFor, allocationsFor, basePlanTotal, copyFiscalYear, copyMonthForward, dailySpent,
  dailyTxns, overFree, planTotal, remainingThisMonth, spentByCategory, unallocated,
} from '../../src/domain/plan';

const ctx: PlanContext = {
  settings: defaultSettings(100000, '2027-04-01', '2027-05-01'),
  plannedExpenses: [],
  monthPlans: [{ month: '2027-04', total: 30000, allocations: { food: 15000, social: 5000 } }],
  adjustments: [{ id: 'a1', sourcePeriodStart: '2027-02', month: '2027-04', amount: 1500 }],
};

const txn = (p: Partial<Txn>): Txn => ({
  id: 't', date: '2027-04-10', kind: 'expense', amount: 0, method: 'cash', source: 'manual', ...p,
});
const txns: Txn[] = [
  txn({ id: '1', amount: 650, categoryId: 'food' }),
  txn({ id: '2', amount: 30000, plannedExpenseId: 'pe1' }),
  txn({ id: '3', amount: -200, categoryId: 'unknown' }),
  txn({ id: '4', amount: 999, categoryId: 'food', date: '2027-05-01' }),
  txn({ id: '5', kind: 'income', amount: 80000 }),
];

describe('plan totals', () => {
  test('base, adjustment, total, allocations, unallocated', () => {
    expect(basePlanTotal(ctx, '2027-04')).toBe(30000);
    expect(adjustmentFor(ctx, '2027-04')).toBe(1500);
    expect(planTotal(ctx, '2027-04')).toBe(31500);
    expect(allocationsFor(ctx, '2027-04')).toEqual({ food: 15000, social: 5000 });
    expect(unallocated(ctx, '2027-04')).toBe(11500);
  });
  test('month without plan uses free amount', () => {
    expect(planTotal(ctx, '2027-05')).toBe(40000);
    expect(allocationsFor(ctx, '2027-05')).toEqual({});
    expect(adjustmentFor(ctx, '2027-05')).toBe(0);
  });
  test('plan with undefined total falls back to free amount', () => {
    const c = { ...ctx, monthPlans: [{ month: '2027-06', allocations: {} }] };
    expect(basePlanTotal(c, '2027-06')).toBe(40000);
  });
  test('overFree', () => {
    const c = { ...ctx, monthPlans: [{ month: '2027-06', total: 45000, allocations: {} }] };
    expect(overFree(c, '2027-06')).toBe(5000);
    expect(overFree(ctx, '2027-04')).toBe(0);
  });
});

describe('spending', () => {
  test('dailyTxns / dailySpent / byCategory', () => {
    expect(dailyTxns(txns, '2027-04').map(t => t.id)).toEqual(['1', '3']);
    expect(dailySpent(txns, '2027-04')).toBe(450);
    expect(spentByCategory(txns, '2027-04')).toEqual({ food: 650, unknown: -200 });
  });
  test('remainingThisMonth', () => {
    expect(remainingThisMonth(ctx, txns, '2027-04')).toBe(31050);
  });
});

describe('copy', () => {
  test('copyMonthForward fills rest of fiscal year, sorted, no mutation', () => {
    const before = JSON.stringify(ctx.monthPlans);
    const out = copyMonthForward(ctx.monthPlans, '2027-04');
    expect(out.filter(p => p.total === 30000).map(p => p.month)).toEqual(fiscalMonths(2027));
    expect(out[3].allocations).toEqual({ food: 15000, social: 5000 });
    out[3].allocations.food = 1;
    expect(JSON.stringify(ctx.monthPlans)).toBe(before);
  });
  test('copyMonthForward keeps other months and handles missing source', () => {
    const plans: MonthPlan[] = [
      { month: '2027-03', total: 1, allocations: {} },
      { month: '2027-04', total: 5, allocations: { a: 1 } },
      { month: '2027-06', total: 9, allocations: {} },
      { month: '2028-04', total: 7, allocations: {} },
    ];
    const out = copyMonthForward(plans, '2027-05');
    expect(out.map(p => p.month)).toEqual([
      '2027-03', '2027-04', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10',
      '2027-11', '2027-12', '2028-01', '2028-02', '2028-03', '2028-04',
    ]);
    expect(out.find(p => p.month === '2027-06')).toEqual({ month: '2027-06', allocations: {} });
    expect(out.find(p => p.month === '2028-04')?.total).toBe(7);
    expect(out.find(p => p.month === '2027-04')?.total).toBe(5);
  });
  test('copyFiscalYear', () => {
    const plans: MonthPlan[] = [
      ...ctx.monthPlans,
      { month: '2028-04', total: 1, allocations: {} },
      { month: '2028-05', total: 2, allocations: {} },
    ];
    const out = copyFiscalYear(plans, 2027, 2028);
    expect(out.find(p => p.month === '2028-04')).toEqual(
      { month: '2028-04', total: 30000, allocations: { food: 15000, social: 5000 } });
    expect(out.find(p => p.month === '2028-05')?.total).toBe(2);
    expect(out.find(p => p.month === '2027-04')?.total).toBe(30000);
    expect(out.map(p => p.month)).toEqual(['2027-04', '2028-04', '2028-05']);
    expect(copyFiscalYear(ctx.monthPlans, 2027, 2028).find(p => p.month === '2028-04')?.total).toBe(30000);
  });
});
