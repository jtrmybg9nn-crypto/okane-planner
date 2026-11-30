import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { openAppDb, loadAll, putItem, deleteItem, replaceAll, putMany } from '../../src/db/db';
import type { AppData, Review, Settings, Goal, Txn } from '../../src/domain/types';

const settings: Settings = {
  startBalance: 10000, startDate: '2026-12-01', monthlyTarget: 40000,
  income: { amount: 80000, intervalMonths: 2, nextDate: '2027-01-10' }, forecastYears: 2,
};
const goal: Goal = { month: '2027-12', targetBalance: 100000 };
const txn = (id: string): Txn => ({ id, date: '2026-12-01', kind: 'expense', amount: 500, categoryId: 'c1', method: 'cash', source: 'manual' });
const review: Review = {
  period: { start: '2026-12', end: '2027-01' }, createdAt: '2027-02-01T00:00:00.000Z', choice: 'save',
  result: { planTotal: 1, actualTotal: 1, diff: 0, income: 0, expense: 1, openingBalance: 0, closingBalance: 0, byCategory: [], unknownTotal: 0, planned: [] },
};
let n = 0;
const open = () => openAppDb(`db-test-${++n}`);

describe('db', () => {
  test('空のDBは settings/goal が null、他は空配列', async () => {
    const db = await open();
    expect(await loadAll(db)).toEqual({
      settings: null, goal: null, categories: [], txns: [], plannedExpenses: [], monthPlans: [], adjustments: [], reviews: [],
    });
  });

  test('putItem → loadAll で全ストアが往復する', async () => {
    const db = await open();
    const cat = { id: 'c1', name: '食費', order: 0 };
    const pe = { id: 'p1', name: '定期', amount: 1000, schedule: { type: 'once' as const, dueDate: '2027-01-01' }, fund: [] };
    const mp = { month: '2026-12', total: 40000, allocations: { c1: 100 } };
    const adj = { id: 'a1', sourcePeriodStart: '2026-12', month: '2027-02', amount: 300 };
    await putItem(db, 'settings', settings);
    await putItem(db, 'goal', goal);
    await putItem(db, 'categories', cat);
    await putItem(db, 'txns', txn('t1'));
    await putItem(db, 'plannedExpenses', pe);
    await putItem(db, 'monthPlans', mp);
    await putItem(db, 'adjustments', adj);
    await putItem(db, 'reviews', review);
    expect(await loadAll(db)).toEqual({
      settings, goal, categories: [cat], txns: [txn('t1')], plannedExpenses: [pe], monthPlans: [mp], adjustments: [adj], reviews: [review],
    });
    expect(await db.get('settings', 'main')).toEqual(settings);
    expect(await db.get('goal', 'main')).toEqual(goal);
    expect(await db.get('reviews', '2026-12')).toEqual(review);
  });

  test('putItem は同じキーを上書きする', async () => {
    const db = await open();
    await putItem(db, 'txns', txn('t1'));
    await putItem(db, 'txns', { ...txn('t1'), amount: 900 });
    const all = await loadAll(db);
    expect(all.txns).toHaveLength(1);
    expect(all.txns[0].amount).toBe(900);
  });

  test('deleteItem で消える。goal は main で解除できる', async () => {
    const db = await open();
    await putItem(db, 'txns', txn('t1'));
    await putItem(db, 'goal', goal);
    await deleteItem(db, 'txns', 't1');
    await deleteItem(db, 'goal', 'main');
    const all = await loadAll(db);
    expect(all.txns).toEqual([]);
    expect(all.goal).toBeNull();
  });

  test('replaceAll は古い行を残さない', async () => {
    const db = await open();
    await putItem(db, 'txns', txn('old'));
    await putItem(db, 'goal', goal);
    const data: AppData = {
      settings, goal: null, categories: [], txns: [txn('new')], plannedExpenses: [], monthPlans: [], adjustments: [], reviews: [review],
    };
    await replaceAll(db, data);
    expect(await loadAll(db)).toEqual(data);
  });

  test('replaceAll の書き込みが失敗したら何も変わらない', async () => {
    const db = await open();
    await putItem(db, 'txns', txn('keep'));
    const bad = { settings: null, goal: null, categories: [], txns: [{ date: 'no id' }], plannedExpenses: [], monthPlans: [], adjustments: [], reviews: [] } as unknown as AppData;
    await expect(replaceAll(db, bad)).rejects.toThrow();
    expect((await loadAll(db)).txns.map((t) => t.id)).toEqual(['keep']);
  });
  test('putMany は複数ストアを1回で書く。失敗したら何も書かない', async () => {
    const db = await open();
    await putMany(db, [{ store: 'settings', value: settings }, { store: 'txns', value: txn('a') }]);
    const d = await loadAll(db);
    expect(d.settings).toEqual(settings);
    expect(d.txns).toEqual([txn('a')]);
    const bad = { id: () => 1 }; // not structured-cloneable -> put throws
    await expect(putMany(db, [{ store: 'txns', value: txn('b') }, { store: 'txns', value: bad }])).rejects.toBeTruthy();
    expect((await loadAll(db)).txns).toEqual([txn('a')]);
  });
  test('putMany は put と delete を同じトランザクションで行い、失敗したら両方戻す', async () => {
    const db = await open();
    await putItem(db, 'txns', txn('a'));
    await putItem(db, 'txns', txn('old'));
    await putMany(db, [{ store: 'txns', value: txn('b') }], [{ store: 'txns', key: 'old' }]);
    expect((await loadAll(db)).txns.map((t) => t.id).sort()).toEqual(['a', 'b']);
    const bad = { id: () => 1 };
    await expect(
      putMany(db, [{ store: 'txns', value: txn('c') }, { store: 'txns', value: bad }], [{ store: 'txns', key: 'a' }]),
    ).rejects.toBeTruthy();
    expect((await loadAll(db)).txns.map((t) => t.id).sort()).toEqual(['a', 'b']);
  });
});
