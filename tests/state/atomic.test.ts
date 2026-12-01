import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const inject = vi.hoisted(() => ({ badCategory: false }));
vi.mock('../../src/domain/defaults', async (orig) => {
  const m = await orig<typeof import('../../src/domain/defaults')>();
  return {
    ...m,
    defaultCategories: () => {
      const cs = m.defaultCategories();
      return inject.badCategory ? cs.map((c, i) => (i === cs.length - 1 ? { ...c, bad: () => 1 } : c)) : cs;
    },
  };
});

import { openAppDb, loadAll, replaceAll, type AppDb } from '../../src/db/db';
import {
  data, today, initStore, completeOnboarding, saveReview, setMonthPlans, saveCategories, receiveAllowance, deleteTxn,
} from '../../src/state/store';
import type { AppData, Review } from '../../src/domain/types';

type Proc = { on(e: string, f: (x: unknown) => void): void; off(e: string, f: (x: unknown) => void): void };
const proc = (globalThis as unknown as { process: Proc }).process;

let n = 0;
let db: AppDb;
const ONB = { startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 };
const bad = () => 1; // functions cannot be stored: the put throws

beforeEach(async () => {
  inject.badCategory = false;
  db = await openAppDb(`atomic-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
});

describe('atomic writes (R27)', () => {
  test('completeOnboarding: a failing category leaves neither settings nor categories', async () => {
    inject.badCategory = true;
    await expect(completeOnboarding(ONB)).rejects.toBeTruthy();
    const d = await loadAll(db);
    expect(d.settings).toBeNull();
    expect(d.categories).toEqual([]);
    expect(data.value.settings).toBeNull();
    expect(data.value.categories).toEqual([]);
    inject.badCategory = false;
    await completeOnboarding(ONB);
    expect((await loadAll(db)).categories).toHaveLength(9);
  });

  test('saveReview: a failing adjustment leaves no review, and a retry does not duplicate adjustments', async () => {
    await completeOnboarding(ONB);
    const r = { period: { start: '2026-12', end: '2027-01' }, createdAt: 'x', choice: 'carry', result: {} } as unknown as Review;
    const good = { sourcePeriodStart: '2026-12', month: '2027-02', amount: 100 };
    const badAdj = { sourcePeriodStart: '2026-12', month: '2027-03', amount: bad as unknown as number };
    await expect(saveReview(r, [good, badAdj])).rejects.toBeTruthy();
    expect((await loadAll(db)).reviews).toEqual([]);
    expect((await loadAll(db)).adjustments).toEqual([]);
    expect(data.value.reviews).toEqual([]);
    expect(data.value.adjustments).toEqual([]);
    await saveReview(r, [good, { ...good, month: '2027-03' }]);
    expect((await loadAll(db)).adjustments).toHaveLength(2);
    expect(data.value.adjustments).toHaveLength(2);
  });

  test('setMonthPlans: a failing plan keeps the old set (puts and deletes together)', async () => {
    await completeOnboarding(ONB);
    await setMonthPlans([{ month: '2026-12', allocations: {} }, { month: '2027-01', allocations: {} }]);
    const before = data.value.monthPlans;
    await expect(setMonthPlans([
      { month: '2027-02', allocations: {} },
      { month: '2027-03', allocations: { x: bad as unknown as number } },
    ])).rejects.toBeTruthy();
    expect((await loadAll(db)).monthPlans.map((p) => p.month).sort()).toEqual(['2026-12', '2027-01']);
    expect(data.value.monthPlans).toBe(before);
  });

  test('saveCategories: a failing category changes nothing', async () => {
    await completeOnboarding(ONB);
    const before = data.value.categories;
    const cs = before.map((c, i) => ({ ...c, name: 'X' + i, ...(i === 8 ? { bad } : {}) }));
    await expect(saveCategories(cs)).rejects.toBeTruthy();
    const byOrder = (xs: { order: number; name: string }[]) => [...xs].sort((a, b) => a.order - b.order).map((c) => c.name);
    expect(byOrder((await loadAll(db)).categories)).toEqual(byOrder(before));
    expect(data.value.categories).toBe(before);
  });

  test('deleteTxn of the latest allowance: a failing settings write keeps the record and nextDate', async () => {
    await completeOnboarding(ONB);
    today.value = '2026-12-25';
    await receiveAllowance();
    const before = data.value;
    data.value = { ...before, settings: { ...before.settings!, bad } as never };
    await expect(deleteTxn(before.txns[0].id)).rejects.toBeTruthy();
    expect((await loadAll(db)).txns).toHaveLength(1);
    expect((await loadAll(db)).settings!.income.nextDate).toBe('2027-02-25');
    expect(data.value.txns).toHaveLength(1);
  });

  test('replaceAll: a good item then a bad one keeps the old data and raises no unhandled rejection', async () => {
    await completeOnboarding(ONB);
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => { unhandled.push(e); };
    proc.on('unhandledRejection', onUnhandled);
    try {
      const before = await loadAll(db);
      const good = { id: 'ok', date: '2026-12-01', kind: 'expense', amount: 1, method: 'cash', source: 'manual' };
      const broken = { date: 'no id' };
      const next = { ...before, txns: [good, broken] } as unknown as AppData;
      await expect(replaceAll(db, next)).rejects.toBeTruthy();
      await new Promise((r) => setTimeout(r, 50));
      expect(await loadAll(db)).toEqual(before);
      expect(unhandled).toEqual([]);
    } finally {
      proc.off('unhandledRejection', onUnhandled);
    }
  });
});
