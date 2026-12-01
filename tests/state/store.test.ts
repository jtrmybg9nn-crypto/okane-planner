import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'vitest';
import { openAppDb, loadAll, type AppDb } from '../../src/db/db';
import { exportBackup, BackupError } from '../../src/db/backup';
import {
  data, ctx, today, initStore, completeOnboarding, addTxn, updateTxn, deleteTxn, receiveAllowance,
  savePlannedExpense, deletePlannedExpense, saveMonthPlan, setMonthPlans, saveReview, saveGoal,
  saveSettings, saveCategories, doReconcile, markBackedUp, restore, deleteCategory,
} from '../../src/state/store';
import type { Review } from '../../src/domain/types';

let n = 0;
let db: AppDb;
const ONB = { startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 };

beforeEach(async () => {
  db = await openAppDb(`store-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
});

const unknownId = () => data.value.categories.find((c) => c.system === 'unknown')!.id;
const foodId = () => data.value.categories.find((c) => c.name === '食費')!.id;

describe('initStore / ctx', () => {
  test('empty db gives empty data and null ctx', () => {
    expect(data.value.settings).toBeNull();
    expect(ctx.value).toBeNull();
  });
  test('ops before onboarding throw', async () => {
    await expect(receiveAllowance()).rejects.toThrow();
  });
});

describe('completeOnboarding', () => {
  test('90,000 / 2 -> 45,000', async () => {
    await completeOnboarding({ ...ONB, amount: 90000 });
    expect(data.value.settings).toMatchObject({
      startBalance: 50000, startDate: '2026-12-10', monthlyTarget: 45000,
      income: { amount: 90000, intervalMonths: 2, nextDate: '2026-12-25' },
    });
    expect(ctx.value?.settings).toBe(data.value.settings);
    expect(data.value.categories).toHaveLength(9);
    const db2 = await loadAll(db);
    expect(db2.settings).toEqual(data.value.settings);
    expect(db2.categories).toHaveLength(9);
  });
  test('80,000 / 3 floors to 26,666', async () => {
    await completeOnboarding({ ...ONB, intervalMonths: 3 });
    expect(data.value.settings!.monthlyTarget).toBe(26666);
  });
});

describe('txns', () => {
  beforeEach(() => completeOnboarding(ONB));
  test('add / update / delete', async () => {
    const t = await addTxn({ date: '2026-12-10', kind: 'expense', amount: 650, categoryId: foodId(), method: 'cash', source: 'manual' });
    expect(t.id).toBeTruthy();
    expect(data.value.txns).toEqual([t]);
    expect((await loadAll(db)).txns).toEqual([t]);
    const u = { ...t, amount: 700 };
    await updateTxn(u);
    expect(data.value.txns).toEqual([u]);
    expect((await loadAll(db)).txns).toEqual([u]);
    await deleteTxn(t.id);
    expect(data.value.txns).toEqual([]);
    expect((await loadAll(db)).txns).toEqual([]);
  });
  test('new array each time', async () => {
    const before = data.value;
    await addTxn({ date: '2026-12-10', kind: 'expense', amount: 1, categoryId: foodId(), method: 'cash', source: 'manual' });
    expect(data.value).not.toBe(before);
    expect(before.txns).toHaveLength(0);
  });
});

describe('receiveAllowance', () => {
  test('records income and advances nextDate', async () => {
    await completeOnboarding(ONB);
    today.value = '2026-12-25';
    await receiveAllowance();
    expect(data.value.txns).toHaveLength(1);
    expect(data.value.txns[0]).toMatchObject({ date: '2026-12-25', kind: 'income', amount: 80000, method: 'cash', source: 'allowance' });
    expect(data.value.settings!.income.nextDate).toBe('2027-02-25');
    const d = await loadAll(db);
    expect(d.txns).toHaveLength(1);
    expect(d.settings!.income.nextDate).toBe('2027-02-25');
  });
  test('concurrent double call records once', async () => {
    await completeOnboarding(ONB);
    today.value = '2026-12-25';
    await Promise.all([receiveAllowance(), receiveAllowance()]);
    for (const d of [data.value, await loadAll(db)]) {
      expect(d.txns.filter((t) => t.source === 'allowance')).toHaveLength(1);
      expect(d.settings!.income.nextDate).toBe('2027-02-25');
    }
  });
  test('eight days before nextDate is a no-op (window closed)', async () => {
    await completeOnboarding(ONB); // nextDate 2026-12-25
    today.value = '2026-12-17';
    await receiveAllowance();
    expect(data.value.txns).toHaveLength(0);
    expect(data.value.settings!.income.nextDate).toBe('2026-12-25');
    expect((await loadAll(db)).txns).toHaveLength(0);
  });
  test('two days early records the allowance on that day and advances from the stored nextDate (R25)', async () => {
    await completeOnboarding(ONB);
    today.value = '2026-12-23';
    await receiveAllowance();
    expect(data.value.txns[0]).toMatchObject({ date: '2026-12-23', amount: 80000, source: 'allowance' });
    expect(data.value.settings!.income.nextDate).toBe('2027-02-25');
  });
  test('seven days before opens the window; a chosen date and amount are used', async () => {
    await completeOnboarding(ONB);
    today.value = '2026-12-18';
    await receiveAllowance({ date: '2026-12-16', amount: 75000 });
    expect(data.value.txns[0]).toMatchObject({ date: '2026-12-16', amount: 75000, source: 'allowance', method: 'cash' });
    expect(data.value.settings!.income.nextDate).toBe('2027-02-25');
    expect((await loadAll(db)).settings!.income.nextDate).toBe('2027-02-25');
  });
  test('deleting the latest allowance record rolls nextDate back one interval, atomically', async () => {
    await completeOnboarding(ONB);
    today.value = '2026-12-23';
    await receiveAllowance();
    const id = data.value.txns[0].id;
    await deleteTxn(id);
    expect(data.value.txns).toHaveLength(0);
    expect(data.value.settings!.income.nextDate).toBe('2026-12-25');
    const d = await loadAll(db);
    expect(d.txns).toHaveLength(0);
    expect(d.settings!.income.nextDate).toBe('2026-12-25');
  });
  test('deleting an older allowance record or a manual income leaves nextDate alone', async () => {
    await completeOnboarding(ONB);
    today.value = '2026-12-25';
    await receiveAllowance();
    today.value = '2027-02-25';
    await receiveAllowance();
    expect(data.value.settings!.income.nextDate).toBe('2027-04-25');
    const [older, latest] = data.value.txns;
    await deleteTxn(older.id);
    expect(data.value.settings!.income.nextDate).toBe('2027-04-25');
    const manual = await addTxn({ date: '2027-03-01', kind: 'income', amount: 5, method: 'cash', source: 'manual' });
    await deleteTxn(manual.id);
    expect(data.value.settings!.income.nextDate).toBe('2027-04-25');
    await deleteTxn(latest.id);
    expect(data.value.settings!.income.nextDate).toBe('2027-02-25');
  });
  test('failed op does not break the chain; concurrent different ops both survive', async () => {
    await completeOnboarding(ONB);
    const now = new Date('2026-12-10T01:02:03Z');
    await expect(deleteTxn(undefined as unknown as string)).rejects.toBeTruthy();
    await Promise.all([saveSettings({ ...data.value.settings!, monthlyTarget: 11111 }), markBackedUp(now)]);
    for (const s of [data.value.settings!, (await loadAll(db)).settings!]) {
      expect(s.monthlyTarget).toBe(11111);
      expect(s.lastBackupAt).toBe(now.toISOString());
    }
  });
});

describe('plannedExpenses', () => {
  beforeEach(() => completeOnboarding(ONB));
  const sched = { type: 'once' as const, dueDate: '2027-03-15' };
  test('new creates fund', async () => {
    await savePlannedExpense({ name: '学費', amount: 50000, schedule: sched });
    const pe = data.value.plannedExpenses[0];
    expect(pe.id).toBeTruthy();
    expect(pe.fund).toEqual([{ from: '2026-12', to: '2027-03', monthly: 12500 }]);
    expect((await loadAll(db)).plannedExpenses).toEqual([pe]);
  });
  test('edit later keeps earlier segments', async () => {
    await savePlannedExpense({ name: '学費', amount: 50000, schedule: sched });
    const id = data.value.plannedExpenses[0].id;
    today.value = '2027-01-05';
    await savePlannedExpense({ id, name: '学費2', amount: 60000, schedule: sched });
    expect(data.value.plannedExpenses).toHaveLength(1);
    const pe = data.value.plannedExpenses[0];
    expect(pe.id).toBe(id);
    expect(pe.name).toBe('学費2');
    expect(pe.fund[0]).toEqual({ from: '2026-12', to: '2026-12', monthly: 12500 });
    expect(pe.fund[1]).toEqual({ from: '2027-01', to: '2027-03', monthly: Math.ceil(47500 / 3) });
    expect((await loadAll(db)).plannedExpenses).toEqual([pe]);
  });
  test('delete archives: keeps the record, clips the fund, keeps linked txns (R23)', async () => {
    await savePlannedExpense({ name: '学費', amount: 50000, schedule: sched });
    const id = data.value.plannedExpenses[0].id;
    await addTxn({ date: '2026-12-10', kind: 'expense', amount: 100, plannedExpenseId: id, method: 'cash', source: 'manual' });
    today.value = '2027-01-05';
    await deletePlannedExpense(id);
    const pe = data.value.plannedExpenses[0];
    expect(data.value.plannedExpenses).toHaveLength(1);
    expect(pe.archivedFrom).toBe('2027-01');
    expect(pe.fund).toEqual([{ from: '2026-12', to: '2026-12', monthly: 12500 }]);
    expect(data.value.txns).toHaveLength(1);
    const d = await loadAll(db);
    expect(d.plannedExpenses).toEqual([pe]);
    expect(d.txns).toHaveLength(1);
  });
  test('archiving in the registration month drops the whole fund', async () => {
    await savePlannedExpense({ name: '学費', amount: 50000, schedule: sched });
    const id = data.value.plannedExpenses[0].id;
    await deletePlannedExpense(id);
    expect(data.value.plannedExpenses[0]).toMatchObject({ archivedFrom: '2026-12', fund: [] });
  });
});

describe('saveSettings target history (R23)', () => {
  beforeEach(() => completeOnboarding(ONB)); // today 2026-12-10, target 40,000
  test('changing the target starts the history and sets the current month', async () => {
    today.value = '2027-02-05';
    await saveSettings({ ...data.value.settings!, monthlyTarget: 30000 });
    expect(data.value.settings!.monthlyTarget).toBe(30000);
    expect(data.value.settings!.targetHistory).toEqual([
      { from: '2026-12', amount: 40000 }, { from: '2027-02', amount: 30000 },
    ]);
    expect((await loadAll(db)).settings!.targetHistory).toEqual(data.value.settings!.targetHistory);
  });
  test('changing again in the same month replaces that entry', async () => {
    today.value = '2027-02-05';
    await saveSettings({ ...data.value.settings!, monthlyTarget: 30000 });
    await saveSettings({ ...data.value.settings!, monthlyTarget: 35000 });
    expect(data.value.settings!.targetHistory).toEqual([
      { from: '2026-12', amount: 40000 }, { from: '2027-02', amount: 35000 },
    ]);
  });
  test('changing in the start month replaces the initial entry', async () => {
    await saveSettings({ ...data.value.settings!, monthlyTarget: 45000 });
    expect(data.value.settings!.targetHistory).toEqual([{ from: '2026-12', amount: 45000 }]);
  });
  test('other saves leave the history alone', async () => {
    await saveSettings({ ...data.value.settings!, forecastYears: 3 });
    expect(data.value.settings!.targetHistory).toBeUndefined();
    today.value = '2027-02-05';
    await saveSettings({ ...data.value.settings!, monthlyTarget: 30000 });
    const h = data.value.settings!.targetHistory;
    await saveSettings({ ...data.value.settings!, forecastYears: 4 });
    expect(data.value.settings!.targetHistory).toEqual(h);
  });
});

describe('month plans', () => {
  test('save upserts by month', async () => {
    await saveMonthPlan({ month: '2026-12', allocations: { a: 1 } });
    await saveMonthPlan({ month: '2026-12', total: 5, allocations: { a: 2 } });
    expect(data.value.monthPlans).toEqual([{ month: '2026-12', total: 5, allocations: { a: 2 } }]);
    expect((await loadAll(db)).monthPlans).toEqual(data.value.monthPlans);
  });
  test('setMonthPlans replaces the set', async () => {
    await saveMonthPlan({ month: '2026-12', allocations: {} });
    await saveMonthPlan({ month: '2027-01', allocations: {} });
    await setMonthPlans([{ month: '2027-01', allocations: { x: 3 } }, { month: '2027-02', allocations: {} }]);
    const months = data.value.monthPlans.map((p) => p.month).sort();
    expect(months).toEqual(['2027-01', '2027-02']);
    expect((await loadAll(db)).monthPlans.map((p) => p.month).sort()).toEqual(['2027-01', '2027-02']);
  });
});

describe('review / goal / settings / categories', () => {
  beforeEach(() => completeOnboarding(ONB));
  test('saveReview writes adjustments', async () => {
    const r = { period: { start: '2026-12', end: '2027-01' }, createdAt: 'x', choice: 'carry', result: {} } as unknown as Review;
    await saveReview(r, [{ sourcePeriodStart: '2026-12', month: '2027-02', amount: 100 }, { sourcePeriodStart: '2026-12', month: '2027-03', amount: 100 }]);
    expect(data.value.reviews).toEqual([r]);
    expect(data.value.adjustments).toHaveLength(2);
    expect(new Set(data.value.adjustments.map((a) => a.id)).size).toBe(2);
    const d = await loadAll(db);
    expect(d.reviews).toEqual([r]);
    expect(d.adjustments).toHaveLength(2);
  });
  test('goal set and null', async () => {
    await saveGoal({ month: '2027-03', targetBalance: 100000 });
    expect(data.value.goal).toEqual({ month: '2027-03', targetBalance: 100000 });
    expect((await loadAll(db)).goal).toEqual(data.value.goal);
    await saveGoal(null);
    expect(data.value.goal).toBeNull();
    expect((await loadAll(db)).goal).toBeNull();
  });
  test('saveSettings', async () => {
    const s = { ...data.value.settings!, monthlyTarget: 33333 };
    await saveSettings(s);
    const expected = { ...s, targetHistory: [{ from: '2026-12', amount: 33333 }] }; // R23: a changed target is dated
    expect(data.value.settings).toEqual(expected);
    expect((await loadAll(db)).settings).toEqual(expected);
  });
  test('saveCategories', async () => {
    const cs = data.value.categories.map((c) => (c.name === '食費' ? { ...c, name: 'ごはん' } : c));
    await saveCategories(cs);
    expect(data.value.categories.find((c) => c.order === 0)!.name).toBe('ごはん');
    expect((await loadAll(db)).categories.find((c) => c.order === 0)!.name).toBe('ごはん');
  });
  test('markBackedUp', async () => {
    const now = new Date('2026-12-10T01:02:03Z');
    await markBackedUp(now);
    expect(data.value.settings!.lastBackupAt).toBe(now.toISOString());
    expect((await loadAll(db)).settings!.lastBackupAt).toBe(now.toISOString());
  });
});

describe('doReconcile', () => {
  beforeEach(() => completeOnboarding(ONB));
  test('shortfall recorded as unknown', async () => {
    const msg = await doReconcile({ cash: 30000, bank: 10000, paypay: 5000 });
    expect(msg).toBe('記録との差 −5,000円を使途不明として記録しました');
    expect(data.value.txns).toHaveLength(1);
    expect(data.value.txns[0]).toMatchObject({ amount: 5000, categoryId: unknownId(), source: 'reconcile', date: '2026-12-10' });
    expect((await loadAll(db)).txns).toHaveLength(1);
  });
  test('match records nothing', async () => {
    const msg = await doReconcile({ cash: 50000, bank: 0, paypay: 0 });
    expect(msg).toBe('記録と実際の残高は一致しています');
    expect(data.value.txns).toEqual([]);
  });
});

describe('restore', () => {
  test('success replaces state', async () => {
    await completeOnboarding(ONB);
    await addTxn({ date: '2026-12-10', kind: 'expense', amount: 5, categoryId: foodId(), method: 'cash', source: 'manual' });
    const text = exportBackup(data.value, new Date());
    const saved = data.value;
    await initStore(await openAppDb(`store-test-${n++}`));
    expect(data.value.settings).toBeNull();
    await restore(text);
    expect(data.value).toEqual(saved);
  });
  test('failure leaves state unchanged', async () => {
    await completeOnboarding(ONB);
    const before = data.value;
    await expect(restore('not json')).rejects.toBeInstanceOf(BackupError);
    expect(data.value).toBe(before);
    expect((await loadAll(db)).settings).toEqual(before.settings);
  });
});

describe('deleteCategory', () => {
  const other = () => data.value.categories.find((c) => c.system === 'other')!.id;
  const spend = (categoryId: string, amount: number) =>
    addTxn({ date: '2026-12-05', kind: 'expense', amount, categoryId, method: 'cash', source: 'manual' });

  test('moves txns to その他, drops allocations, removes the category, persists', async () => {
    await completeOnboarding(ONB);
    const food = foodId();
    const daily = data.value.categories.find((c) => c.name === '日用品')!.id;
    await spend(food, 100);
    await spend(food, 200);
    await spend(daily, 300);
    await saveMonthPlan({ month: '2026-12', total: 40000, allocations: { [food]: 5000, [daily]: 3000 } });
    await saveMonthPlan({ month: '2027-01', allocations: { [daily]: 1000 } });
    expect(await deleteCategory(food)).toBe(2);
    expect(data.value.categories.some((c) => c.id === food)).toBe(false);
    expect(data.value.txns.filter((t) => t.categoryId === other()).map((t) => t.amount).sort()).toEqual([100, 200]);
    expect(data.value.txns.find((t) => t.amount === 300)!.categoryId).toBe(daily);
    expect(data.value.monthPlans.find((p) => p.month === '2026-12')).toEqual({
      month: '2026-12', total: 40000, allocations: { [daily]: 3000 },
    });
    expect(data.value.monthPlans.find((p) => p.month === '2027-01')!.allocations).toEqual({ [daily]: 1000 });
    const saved = await loadAll(db);
    expect(saved.categories.some((c) => c.id === food)).toBe(false);
    expect(saved.txns.filter((t) => t.categoryId === other())).toHaveLength(2);
    expect(saved.monthPlans.find((p) => p.month === '2026-12')!.allocations).toEqual({ [daily]: 3000 });
  });
  test('throws for 使途不明, その他 and unknown ids', async () => {
    await completeOnboarding(ONB);
    await expect(deleteCategory(unknownId())).rejects.toThrow();
    await expect(deleteCategory(other())).rejects.toThrow();
    await expect(deleteCategory('nope')).rejects.toThrow();
    expect(data.value.categories).toHaveLength(9);
  });
});
