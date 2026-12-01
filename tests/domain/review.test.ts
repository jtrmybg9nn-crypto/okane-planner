import { describe, expect, test } from 'vitest';
import type { Category, PlanContext, PlannedExpense, Txn } from '../../src/domain/types';
import { defaultSettings } from '../../src/domain/defaults';
import { createFund } from '../../src/domain/sinkingFund';
import { adjustmentsFromChoice, computeReview } from '../../src/domain/review';

const schedule = { type: 'once', dueDate: '2027-01-20' } as const;
const pass: PlannedExpense = {
  id: 'pass', name: '定期券', amount: 30000, schedule, fund: createFund(30000, schedule, '2026-12'),
};
const ctx: PlanContext = {
  settings: defaultSettings(100000, '2026-12-01', '2026-12-25'),
  plannedExpenses: [pass],
  monthPlans: [
    { month: '2026-12', total: 30000, allocations: { food: 15000 } },
    { month: '2027-01', total: 30000, allocations: {} },
  ],
  adjustments: [],
};
const categories: Category[] = [
  { id: 'unknown', name: '使途不明', order: 3, system: 'unknown' },
  { id: 'food', name: '食費', order: 1 },
  { id: 'social', name: '交際', order: 2 },
];
const txn = (p: Partial<Txn>): Txn => ({
  id: 't', date: '2026-12-10', kind: 'expense', amount: 0, method: 'cash', source: 'manual', ...p,
});
const txns: Txn[] = [
  txn({ id: '1', categoryId: 'food', amount: 31500, date: '2026-12-10' }),
  txn({ id: '2', categoryId: 'social', amount: 8000, date: '2027-01-05' }),
  txn({ id: '3', categoryId: 'unknown', amount: 1200, date: '2027-01-06' }),
  txn({ id: '4', plannedExpenseId: 'pass', amount: 30000, date: '2027-01-20' }),
  txn({ id: '5', kind: 'income', amount: 80000, date: '2026-12-25', source: 'allowance' }),
  // outside the period: must be ignored
  txn({ id: '6', categoryId: 'food', amount: 999, date: '2027-02-01' }),
  txn({ id: '7', kind: 'income', amount: 5, date: '2026-11-30' }),
];
const balances: Record<string, number> = { '2026-11': 100000, '2027-01': 90000 };
const balanceAtEndOf = (m: string) => balances[m] ?? -1;

describe('computeReview', () => {
  const r = computeReview({ ctx, txns, categories, period: { start: '2026-12', end: '2027-01' }, balanceAtEndOf });

  test('totals', () => {
    expect(r.planTotal).toBe(60000);
    expect(r.actualTotal).toBe(40700);
    expect(r.diff).toBe(19300);
    expect(r.income).toBe(80000);
    expect(r.expense).toBe(70700);
  });
  test('balances come from balanceAtEndOf(start-1) and (end)', () => {
    expect(r.openingBalance).toBe(100000);
    expect(r.closingBalance).toBe(90000);
  });
  test('byCategory in order, plan only where allocated', () => {
    expect(r.byCategory).toEqual([
      { categoryId: 'food', plan: 15000, actual: 31500, rate: 2.1 },
      { categoryId: 'social', actual: 8000 },
      { categoryId: 'unknown', actual: 1200 },
    ]);
  });
  test('unknownTotal', () => {
    expect(r.unknownTotal).toBe(1200);
  });
  test('planned', () => {
    expect(r.planned).toEqual([
      { plannedExpenseId: 'pass', name: '定期券', dueMonth: '2027-01', planned: 30000, paid: 30000 },
    ]);
  });
  test('recurring expense gives one row, planned multiplied by due months', () => {
    const rec: PlannedExpense = {
      id: 'rent', name: '家賃', amount: 1000,
      schedule: { type: 'recurring', intervalMonths: 1, firstDueDate: '2026-11-01' }, fund: [],
    };
    const r2 = computeReview({
      ctx: { ...ctx, plannedExpenses: [rec] },
      txns: [txn({ plannedExpenseId: 'rent', amount: 1000, date: '2027-01-01' })],
      categories, period: { start: '2026-12', end: '2027-01' }, balanceAtEndOf,
    });
    expect(r2.planned).toEqual([
      { plannedExpenseId: 'rent', name: '家賃', dueMonth: '2026-12', planned: 2000, paid: 1000 },
    ]);
  });
  test('no due month in period means no planned row', () => {
    const r3 = computeReview({ ctx, txns: [], categories, period: { start: '2027-02', end: '2027-03' }, balanceAtEndOf });
    expect(r3.planned).toEqual([]);
  });
});

describe('adjustmentsFromChoice', () => {
  const p = { start: '2026-12', end: '2027-01' };
  test('carry splits positive diff, remainder first', () => {
    expect(adjustmentsFromChoice(p, 3001, 'carry')).toEqual([
      { sourcePeriodStart: '2026-12', month: '2027-02', amount: 1501 },
      { sourcePeriodStart: '2026-12', month: '2027-03', amount: 1500 },
    ]);
  });
  test('recover splits negative diff', () => {
    expect(adjustmentsFromChoice(p, -4000, 'recover').map(a => a.amount)).toEqual([-2000, -2000]);
  });
  test('other combinations give nothing', () => {
    expect(adjustmentsFromChoice(p, 3001, 'save')).toEqual([]);
    expect(adjustmentsFromChoice(p, 3001, 'recover')).toEqual([]);
    expect(adjustmentsFromChoice(p, -4000, 'carry')).toEqual([]);
    expect(adjustmentsFromChoice(p, -4000, 'accept')).toEqual([]);
    expect(adjustmentsFromChoice(p, 0, 'carry')).toEqual([]);
  });
});

describe('computeReview: first period is clipped to the start month (R22)', () => {
  const settings = defaultSettings(50000, '2026-12-10', '2027-01-25'); // 2-month cycle, target 40,000
  const c: PlanContext = { settings, plannedExpenses: [], monthPlans: [], adjustments: [] };
  const spent = [txn({ id: 'a', categoryId: 'food', amount: 38000, date: '2026-12-15' })];
  const seen: string[] = [];
  const r = computeReview({
    ctx: c, txns: spent, categories, period: { start: '2026-11', end: '2026-12' },
    balanceAtEndOf: (m) => { seen.push(m); return 1; },
  });

  test('counts only the start month onward', () => {
    expect(r.planTotal).toBe(40000);
    expect(r.actualTotal).toBe(38000);
    expect(r.diff).toBe(2000);
  });
  test('opening balance is taken before the first counted month', () => {
    expect(seen).toContain('2026-11');
  });
  test('adjustments still use the full stored period, so the next period stays aligned', () => {
    const adj = adjustmentsFromChoice({ start: '2026-11', end: '2026-12' }, 2000, 'carry');
    expect(adj.map(a => a.month)).toEqual(['2027-01', '2027-02']);
  });
});

describe('computeReview: paid is matched to occurrences (R24, scenario B)', () => {
  const sched = { type: 'once', dueDate: '2027-01-15' } as const;
  const early: PlannedExpense = { id: 'pass', name: '定期券', amount: 30000, schedule: sched, fund: [] };
  const base = (m: string): PlanContext => ({
    settings: defaultSettings(0, '2026-10-01', '2026-12-25'), plannedExpenses: [early],
    monthPlans: [], adjustments: [],
  });
  const review = (period: { start: string; end: string }, t: Txn[]) =>
    computeReview({ ctx: base(period.start), txns: t, categories, period, balanceAtEndOf });

  test('a payment made the month before the due month counts for the period of the due month', () => {
    const paid = txn({ id: 'p', plannedExpenseId: 'pass', amount: 30000, date: '2026-12-10' });
    expect(review({ start: '2027-01', end: '2027-02' }, [paid]).planned).toEqual([
      { plannedExpenseId: 'pass', name: '定期券', dueMonth: '2027-01', planned: 30000, paid: 30000 },
    ]);
  });
  test('the earlier period does not list it and a payment outside the due period is not double counted', () => {
    const paid = txn({ id: 'p', plannedExpenseId: 'pass', amount: 30000, date: '2026-12-10' });
    expect(review({ start: '2026-11', end: '2026-12' }, [paid]).planned).toEqual([]);
  });
});

describe('computeReview: split payments and one horizon (R32)', () => {
  const settings = defaultSettings(0, '2026-12-01', '2026-12-25');
  const mk = (pe: PlannedExpense): PlanContext => ({ settings, plannedExpenses: [pe], monthPlans: [], adjustments: [] });
  const review = (pe: PlannedExpense, t: Txn[], period: { start: string; end: string }) =>
    computeReview({ ctx: mk(pe), txns: t, categories, period, balanceAtEndOf });

  test('a one-time expense paid in two parts shows the full amount paid', () => {
    const pe: PlannedExpense = { id: 'o', name: '教材代', amount: 30000, schedule: { type: 'once', dueDate: '2027-01-15' }, fund: [] };
    const t = [
      txn({ id: '1', plannedExpenseId: 'o', amount: 20000, date: '2027-01-10' }),
      txn({ id: '2', plannedExpenseId: 'o', amount: 10000, date: '2027-01-11' }),
    ];
    expect(review(pe, t, { start: '2026-12', end: '2027-01' }).planned[0]).toMatchObject({ planned: 30000, paid: 30000 });
  });

  test('N3: payments are counted once across consecutive reviews', () => {
    const pe: PlannedExpense = {
      id: 'm', name: '会費', amount: 5000, schedule: { type: 'recurring', intervalMonths: 1, firstDueDate: '2026-12-25' }, fund: [],
    };
    const t = [
      txn({ id: '1', plannedExpenseId: 'm', amount: 5000, date: '2027-01-25' }),
      txn({ id: '2', plannedExpenseId: 'm', amount: 5000, date: '2027-02-25' }),
      txn({ id: '3', plannedExpenseId: 'm', amount: 5000, date: '2027-02-27' }),
    ];
    const first = review(pe, t, { start: '2026-12', end: '2027-01' }).planned[0].paid;
    const second = review(pe, t, { start: '2027-02', end: '2027-03' }).planned[0].paid;
    expect(first + second).toBe(15000);
  });

  test('N6: a bill recorded late stays in its own period', () => {
    const pe: PlannedExpense = {
      id: 'm', name: '携帯代', amount: 8000, schedule: { type: 'recurring', intervalMonths: 1, firstDueDate: '2027-01-05' }, fund: [],
    };
    const t = [
      txn({ id: '1', plannedExpenseId: 'm', amount: 8000, date: '2027-01-22' }),
      txn({ id: '2', plannedExpenseId: 'm', amount: 8000, date: '2027-02-05' }),
      txn({ id: '3', plannedExpenseId: 'm', amount: 8000, date: '2027-03-05' }),
    ];
    expect(review(pe, t, { start: '2026-12', end: '2027-01' }).planned[0]).toMatchObject({ planned: 8000, paid: 8000 });
  });
});
