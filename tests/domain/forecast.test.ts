import { describe, expect, test } from 'vitest';
import type { AppData, PlannedExpense, Settings, Txn } from '../../src/domain/types';
import { defaultSettings } from '../../src/domain/defaults';
import { createFund } from '../../src/domain/sinkingFund';
import { forecast, forecastMonths } from '../../src/domain/forecast';

const settings = defaultSettings(50000, '2026-12-01', '2026-12-25');
const txn = (p: Partial<Txn>): Txn => ({
  id: 't', date: '2026-12-03', kind: 'expense', amount: 0, method: 'cash', source: 'manual', ...p,
});
const base = (over: Partial<Omit<AppData, "settings">> = {}): AppData & { settings: Settings } => ({
  settings, categories: [], txns: [], plannedExpenses: [], monthPlans: [], adjustments: [],
  reviews: [], goal: null, ...over,
});
const txns = [txn({ id: 'a', date: '2026-11-30', amount: 999 }), txn({ id: 'b', amount: 650, categoryId: 'food' })];
const summary = (rows: ReturnType<typeof forecast>) => rows.map(r => [r.month, r.kind, r.balance]);

describe('forecastMonths', () => {
  test('uses goal month when it is further out', () => {
    expect(forecastMonths(2, { month: '2030-03', targetBalance: 0 }, '2026-12-10')).toBe(40);
  });
  test('uses 12 * years otherwise', () => {
    expect(forecastMonths(2, null, '2026-12-10')).toBe(24);
    expect(forecastMonths(2, { month: '2027-01', targetBalance: 0 }, '2026-12-10')).toBe(24);
  });
});

describe('forecast', () => {
  test('current and plan rows', () => {
    const rows = forecast({ data: base({ txns }), today: '2026-12-10', months: 3 });
    expect(summary(rows)).toEqual([
      ['2026-12', 'current', 90000],
      ['2027-01', 'plan', 50000],
      ['2027-02', 'plan', 90000],
    ]);
    expect(rows[0]).toMatchObject({ income: 80000, spending: 40000 - 650 + 650, plannedPayments: [], periodStart: true });
    expect(rows[1]).toMatchObject({ income: 0, spending: 40000, periodStart: false });
    expect(rows[2]).toMatchObject({ income: 80000, periodStart: true });
  });

  test('received allowance is not added again', () => {
    const t = [...txns, txn({ id: 'c', date: '2026-12-02', kind: 'income', amount: 80000, source: 'allowance' })];
    const rows = forecast({ data: base({ txns: t }), today: '2026-12-10', months: 1 });
    expect(rows[0].balance).toBe(49350 + 80000 - (40000 - 650));
    expect(rows[0].income).toBe(80000);
  });

  test('planned expense due in a plan month', () => {
    const pe: PlannedExpense = {
      id: 'p1', name: '定期券', amount: 30000,
      schedule: { type: 'once', dueDate: '2027-01-20' },
      fund: createFund(30000, { type: 'once', dueDate: '2027-01-20' }, '2026-12'),
    };
    const rows = forecast({ data: base({ txns, plannedExpenses: [pe] }), today: '2026-12-10', months: 3 });
    expect(summary(rows)).toEqual([
      ['2026-12', 'current', 105000],
      ['2027-01', 'plan', 50000],
      ['2027-02', 'plan', 90000],
    ]);
    expect(rows[1].plannedPayments).toEqual([{ name: '定期券', amount: 30000 }]);
  });

  test('unpaid planned expense due this month is deducted; paid one is not', () => {
    const pe: PlannedExpense = {
      id: 'p1', name: '保険', amount: 10000,
      schedule: { type: 'once', dueDate: '2026-12-20' }, fund: [],
    };
    const unpaid = forecast({ data: base({ plannedExpenses: [pe] }), today: '2026-12-10', months: 1 });
    expect(unpaid[0].balance).toBe(50000 + 80000 - 40000 - 10000);
    expect(unpaid[0].plannedPayments).toEqual([{ name: '保険', amount: 10000 }]);
    const paid = [txn({ id: 'x', date: '2026-12-05', amount: 10000, plannedExpenseId: 'p1' })];
    const rows = forecast({ data: base({ plannedExpenses: [pe], txns: paid }), today: '2026-12-10', months: 1 });
    expect(rows[0].balance).toBe(50000 - 10000 + 80000 - 40000);
    expect(rows[0].spending).toBe(10000 + 40000);
  });

  test('past months are actual rows', () => {
    const t = [
      txn({ id: 'a', date: '2026-12-03', amount: 1000 }),
      txn({ id: 'b', date: '2027-01-10', amount: 2000 }),
      txn({ id: 'c', date: '2027-01-12', amount: 5000, plannedExpenseId: 'p1' }),
      txn({ id: 'd', date: '2026-12-25', kind: 'income', amount: 80000, source: 'allowance' }),
    ];
    const pe: PlannedExpense = {
      id: 'p1', name: '保険', amount: 5000, schedule: { type: 'once', dueDate: '2027-01-12' }, fund: [],
    };
    const rows = forecast({ data: base({ txns: t, plannedExpenses: [pe] }), today: '2027-02-10', months: 2 });
    expect(rows.map(r => [r.month, r.kind])).toEqual([
      ['2026-12', 'actual'], ['2027-01', 'actual'], ['2027-02', 'current'], ['2027-03', 'plan'],
    ]);
    expect(rows[0]).toMatchObject({ balance: 129000, income: 80000, spending: 1000, plannedPayments: [], periodStart: true });
    expect(rows[1]).toMatchObject({
      balance: 122000, income: 0, spending: 7000, plannedPayments: [{ name: '保険', amount: 5000 }],
    });
  });
});

describe('forecast: payments matched to occurrences (R24, scenario B)', () => {
  const sched = { type: 'once', dueDate: '2027-01-15' } as const;
  const pe: PlannedExpense = { id: 'p1', name: '定期券', amount: 30000, schedule: sched, fund: createFund(30000, sched, '2026-12') };
  const early = txn({ id: 'early', date: '2026-12-10', amount: 30000, plannedExpenseId: 'p1' });

  test('paid early: the due month is not reduced again', () => {
    const rows = forecast({ data: base({ txns: [early], plannedExpenses: [pe] }), today: '2026-12-10', months: 4 });
    expect(summary(rows)).toEqual([
      ['2026-12', 'current', 75000], ['2027-01', 'plan', 50000], ['2027-02', 'plan', 90000], ['2027-03', 'plan', 50000],
    ]);
    expect(rows[1].plannedPayments).toEqual([]);
  });
  test('in the due month the current row does not subtract it again', () => {
    const rows = forecast({ data: base({ txns: [early], plannedExpenses: [pe] }), today: '2027-01-05', months: 2 });
    const cur = rows.find((r) => r.kind === 'current')!;
    expect(cur.month).toBe('2027-01');
    expect(cur.balance).toBe(20000 - 25000);
  });
});

describe('forecast: split and partial payments (R32, N1)', () => {
  const s100 = { ...defaultSettings(100000, '2026-12-10', '2026-12-25') };
  const base100 = (over: Partial<Omit<AppData, 'settings'>>) => ({ ...base(over), settings: s100 });
  const sched = { type: 'recurring', intervalMonths: 1, firstDueDate: '2027-01-27' } as const;
  const phone: PlannedExpense = { id: 'ph', name: '携帯代', amount: 8000, schedule: sched, fund: createFund(8000, sched, '2026-12') };
  const pay = (id: string, amount: number) => txn({ id, date: '2027-01-27', amount, plannedExpenseId: 'ph' });
  const run = (t: Txn[], today = '2027-01-28', months = 4) =>
    forecast({ data: base100({ txns: t, plannedExpenses: [phone] }), today, months });

  test('N1: a payment recorded in two parts equals one payment', () => {
    const split = run([pay('a', 5000), pay('b', 3000)]);
    const single = run([pay('a', 8000)]);
    expect(split.map(r => [r.month, r.balance, r.spending])).toEqual(single.map(r => [r.month, r.balance, r.spending]));
    expect(split.filter(r => r.kind === 'plan').map(r => r.plannedPayments)).toEqual(single.filter(r => r.kind === 'plan').map(r => r.plannedPayments));
  });

  test('a partial payment leaves its remainder in the current row', () => {
    const none = run([]);
    const part = run([pay('a', 5000)]);
    const cur = (rows: ReturnType<typeof run>) => rows.find(r => r.kind === 'current')!;
    expect(cur(part).balance).toBe(cur(none).balance); // 5,000 paid + 3,000 still owed = 8,000 either way
    expect(cur(part).spending).toBe(cur(none).spending);
  });

  test('a partial payment before the due month leaves its remainder as the plan row amount', () => {
    const sch = { type: 'once', dueDate: '2027-03-15' } as const;
    const book: PlannedExpense = { id: 'bk', name: '教材代', amount: 30000, schedule: sch, fund: [] };
    const part = forecast({
      data: base100({ plannedExpenses: [book], txns: [txn({ id: 'p', date: '2027-01-04', amount: 20000, plannedExpenseId: 'bk' })] }),
      today: '2027-01-05', months: 3,
    });
    const none = forecast({ data: base100({ plannedExpenses: [book] }), today: '2027-01-05', months: 3 });
    const mar = part.find(r => r.month === '2027-03')!;
    expect(mar.plannedPayments).toEqual([{ name: '教材代', amount: 10000 }]);
    expect(mar.spending - none.find(r => r.month === '2027-03')!.spending).toBe(-20000);
  });

  test('N6: a bill recorded late stays with its own month; later rows equal the on-time rows', () => {
    const sch = { type: 'recurring', intervalMonths: 1, firstDueDate: '2027-01-05' } as const;
    const ph: PlannedExpense = { id: 'ph', name: '携帯代', amount: 8000, schedule: sch, fund: createFund(8000, sch, '2026-12') };
    const rows = (dates: string[]) => forecast({
      data: base100({ plannedExpenses: [ph], txns: dates.map((d, i) => txn({ id: `p${i}`, date: d, amount: 8000, plannedExpenseId: 'ph' })) }),
      today: '2027-03-10', months: 4,
    });
    const late = rows(['2027-01-22', '2027-02-05', '2027-03-05']);
    const onTime = rows(['2027-01-05', '2027-02-05', '2027-03-05']);
    const future = (r: ReturnType<typeof rows>) => r.filter(x => x.month >= '2027-04').map(x => x.balance);
    expect(future(late)).toEqual([84000, 44000, 84000]);
    expect(future(late)).toEqual(future(onTime));
    expect(late.find(r => r.month === '2027-04')!.plannedPayments).toEqual([{ name: '携帯代', amount: 8000 }]);
  });
});
