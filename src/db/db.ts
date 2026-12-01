import { openDB, type IDBPDatabase } from 'idb';
import type { AppData } from '../domain/types';

export type StoreName =
  | 'settings' | 'goal' | 'categories' | 'txns'
  | 'plannedExpenses' | 'monthPlans' | 'adjustments' | 'reviews';
export type AppDb = IDBPDatabase;

const ALL_STORES: StoreName[] = [
  'settings', 'goal', 'categories', 'txns', 'plannedExpenses', 'monthPlans', 'adjustments', 'reviews',
];
const SINGLE: StoreName[] = ['settings', 'goal'];
const isSingle = (s: StoreName) => SINGLE.includes(s);

export async function openAppDb(name = 'okane-planner'): Promise<AppDb> {
  return openDB(name, 1, {
    upgrade(db, oldVersion) {
      if (oldVersion >= 1) return; // v1 stores exist; later versions add their own steps here
      db.createObjectStore('settings');
      db.createObjectStore('goal');
      db.createObjectStore('categories', { keyPath: 'id' });
      db.createObjectStore('txns', { keyPath: 'id' });
      db.createObjectStore('plannedExpenses', { keyPath: 'id' });
      db.createObjectStore('monthPlans', { keyPath: 'month' });
      db.createObjectStore('adjustments', { keyPath: 'id' });
      db.createObjectStore('reviews', { keyPath: 'period.start' });
    },
  });
}

export async function loadAll(db: AppDb): Promise<AppData> {
  const tx = db.transaction(ALL_STORES, 'readonly');
  const [settings, goal, categories, txns, plannedExpenses, monthPlans, adjustments, reviews] = await Promise.all([
    tx.objectStore('settings').get('main'),
    tx.objectStore('goal').get('main'),
    tx.objectStore('categories').getAll(),
    tx.objectStore('txns').getAll(),
    tx.objectStore('plannedExpenses').getAll(),
    tx.objectStore('monthPlans').getAll(),
    tx.objectStore('adjustments').getAll(),
    tx.objectStore('reviews').getAll(),
  ]);
  return {
    settings: settings ?? null, goal: goal ?? null,
    categories, txns, plannedExpenses, monthPlans, adjustments, reviews,
  };
}

export async function putItem(db: AppDb, store: StoreName, value: unknown): Promise<void> {
  if (isSingle(store)) await db.put(store, value, 'main');
  else await db.put(store, value);
}

export async function deleteItem(db: AppDb, store: StoreName, key: string): Promise<void> {
  await db.delete(store, key);
}

export async function replaceAll(db: AppDb, data: AppData): Promise<void> {
  const tx = db.transaction(ALL_STORES, 'readwrite');
  const writes: Promise<unknown>[] = [];
  try {
    await Promise.all(ALL_STORES.map((s) => tx.objectStore(s).clear()));
    if (data.settings) writes.push(tx.objectStore('settings').put(data.settings, 'main'));
    if (data.goal) writes.push(tx.objectStore('goal').put(data.goal, 'main'));
    for (const s of ['categories', 'txns', 'plannedExpenses', 'monthPlans', 'adjustments', 'reviews'] as const) {
      for (const item of data[s]) writes.push(tx.objectStore(s).put(item));
    }
    await Promise.all(writes);
    await tx.done;
  } catch (e) {
    for (const w of writes) w.catch(() => undefined); // aborted requests reject too
    try { tx.abort(); } catch { /* already finished */ }
    await tx.done.catch(() => undefined);
    throw e;
  }
}

/** Write (and delete) several items in ONE readwrite transaction; any failure aborts all of them. */
export async function putMany(
  db: AppDb,
  entries: { store: StoreName; value: unknown }[],
  deletes: { store: StoreName; key: string }[] = [],
): Promise<void> {
  const stores = [...new Set([...entries.map((e) => e.store), ...deletes.map((d) => d.store)])];
  if (stores.length === 0) return;
  const tx = db.transaction(stores, 'readwrite');
  const writes: Promise<unknown>[] = [];
  try {
    for (const e of entries) {
      const os = tx.objectStore(e.store);
      writes.push(isSingle(e.store) ? os.put(e.value, 'main') : os.put(e.value));
    }
    for (const d of deletes) writes.push(tx.objectStore(d.store).delete(d.key));
    await Promise.all(writes);
    await tx.done;
  } catch (e) {
    for (const w of writes) w.catch(() => undefined); // aborted requests reject too
    try { tx.abort(); } catch { /* already finished */ }
    await tx.done.catch(() => undefined);
    throw e;
  }
}
