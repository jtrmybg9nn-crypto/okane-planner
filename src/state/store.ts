import { computed, signal } from '@preact/signals';
import { deleteItem, loadAll, putItem, type AppDb, type StoreName } from '../db/db';
import { restoreFromText } from '../db/backup';
import { currentBalance } from '../domain/balance';
import { defaultCategories, defaultSettings, newId } from '../domain/defaults';
import { addMonthsToDate, todayLocal, ymOf } from '../domain/month';
import { reconcile } from '../domain/reconcile';
import { createFund, rescheduleFund } from '../domain/sinkingFund';
import type {
  AppData, Adjustment, Category, Goal, ISODate, MonthPlan, PlanContext, PlannedExpense,
  Review, Schedule, Settings, Txn,
} from '../domain/types';

const emptyData = (): AppData => ({
  settings: null, categories: [], txns: [], plannedExpenses: [], monthPlans: [],
  adjustments: [], reviews: [], goal: null,
});

export const data = signal<AppData>(emptyData());
export const today = signal<ISODate>(todayLocal());
export const ctx = computed<PlanContext | null>(() => {
  const d = data.value;
  return d.settings
    ? { settings: d.settings, plannedExpenses: d.plannedExpenses, monthPlans: d.monthPlans, adjustments: d.adjustments }
    : null;
});

let db: AppDb | null = null;

function needDb(): AppDb {
  if (!db) throw new Error('store is not initialized');
  return db;
}
function needSettings(): Settings {
  const s = data.value.settings;
  if (!s) throw new Error('onboarding is not complete');
  return s;
}
const patch = (p: Partial<AppData>) => { data.value = { ...data.value, ...p }; };
const put = (store: StoreName, v: unknown) => putItem(needDb(), store, v);
const upsert = <T>(list: T[], item: T, same: (a: T) => boolean): T[] =>
  list.some(same) ? list.map((x) => (same(x) ? item : x)) : [...list, item];

export async function initStore(d: AppDb): Promise<void> {
  db = d;
  data.value = await loadAll(d);
}

export async function completeOnboarding(i: {
  startBalance: number; nextDate: ISODate; amount: number; intervalMonths: number;
}): Promise<void> {
  needDb();
  const settings: Settings = {
    ...defaultSettings(i.startBalance, today.value, i.nextDate),
    income: { amount: i.amount, intervalMonths: i.intervalMonths, nextDate: i.nextDate },
    monthlyTarget: Math.floor(i.amount / i.intervalMonths),
  };
  const categories = defaultCategories();
  await put('settings', settings);
  for (const c of categories) await put('categories', c);
  patch({ settings, categories });
}

export async function addTxn(t: Omit<Txn, 'id'>): Promise<Txn> {
  const txn: Txn = { ...t, id: newId() };
  await put('txns', txn);
  patch({ txns: [...data.value.txns, txn] });
  return txn;
}

export async function updateTxn(t: Txn): Promise<void> {
  await put('txns', t);
  patch({ txns: upsert(data.value.txns, t, (x) => x.id === t.id) });
}

export async function deleteTxn(id: string): Promise<void> {
  await deleteItem(needDb(), 'txns', id);
  patch({ txns: data.value.txns.filter((t) => t.id !== id) });
}

export async function receiveAllowance(): Promise<void> {
  const s = needSettings();
  await addTxn({ date: today.value, kind: 'income', amount: s.income.amount, method: 'cash', source: 'allowance' });
  const next: Settings = {
    ...s, income: { ...s.income, nextDate: addMonthsToDate(s.income.nextDate, s.income.intervalMonths) },
  };
  await put('settings', next);
  patch({ settings: next });
}

export async function savePlannedExpense(
  pe: { id?: string; name: string; amount: number; schedule: Schedule },
): Promise<void> {
  needDb();
  const month = ymOf(today.value);
  const existing = pe.id ? data.value.plannedExpenses.find((x) => x.id === pe.id) : undefined;
  const saved: PlannedExpense = existing
    ? { ...existing, name: pe.name, amount: pe.amount, schedule: pe.schedule,
        fund: rescheduleFund(existing, { amount: pe.amount, schedule: pe.schedule }, month) }
    : { id: newId(), name: pe.name, amount: pe.amount, schedule: pe.schedule,
        fund: createFund(pe.amount, pe.schedule, month) };
  await put('plannedExpenses', saved);
  patch({ plannedExpenses: upsert(data.value.plannedExpenses, saved, (x) => x.id === saved.id) });
}

export async function deletePlannedExpense(id: string): Promise<void> {
  await deleteItem(needDb(), 'plannedExpenses', id);
  patch({ plannedExpenses: data.value.plannedExpenses.filter((p) => p.id !== id) });
}

export async function saveMonthPlan(p: MonthPlan): Promise<void> {
  await put('monthPlans', p);
  patch({ monthPlans: upsert(data.value.monthPlans, p, (x) => x.month === p.month) });
}

export async function setMonthPlans(plans: MonthPlan[]): Promise<void> {
  const d = needDb();
  const keep = new Set(plans.map((p) => p.month));
  for (const p of data.value.monthPlans) if (!keep.has(p.month)) await deleteItem(d, 'monthPlans', p.month);
  for (const p of plans) await put('monthPlans', p);
  patch({ monthPlans: [...plans] });
}

export async function saveReview(r: Review, adjustments: Omit<Adjustment, 'id'>[]): Promise<void> {
  const adj: Adjustment[] = adjustments.map((a) => ({ ...a, id: newId() }));
  await put('reviews', r);
  for (const a of adj) await put('adjustments', a);
  patch({
    reviews: upsert(data.value.reviews, r, (x) => x.period.start === r.period.start),
    adjustments: [...data.value.adjustments, ...adj],
  });
}

export async function saveGoal(g: Goal | null): Promise<void> {
  if (g) await put('goal', g);
  else await deleteItem(needDb(), 'goal', 'main');
  patch({ goal: g });
}

export async function saveSettings(s: Settings): Promise<void> {
  await put('settings', s);
  patch({ settings: s });
}

export async function saveCategories(cs: Category[]): Promise<void> {
  for (const c of cs) await put('categories', c);
  patch({
    categories: cs.reduce((list, c) => upsert(list, c, (x) => x.id === c.id), data.value.categories),
  });
}

export async function doReconcile(actual: { cash: number; bank: number; paypay: number }): Promise<string> {
  const s = needSettings();
  const unknown = data.value.categories.find((c) => c.system === 'unknown');
  if (!unknown) throw new Error('unknown category is missing');
  const r = reconcile({
    recorded: currentBalance(s, data.value.txns), actual, unknownCategoryId: unknown.id, today: today.value,
  });
  if (r.txn) await addTxn(r.txn);
  return r.message;
}

export async function markBackedUp(now: Date): Promise<void> {
  await saveSettings({ ...needSettings(), lastBackupAt: now.toISOString() });
}

export async function restore(text: string): Promise<void> {
  data.value = await restoreFromText(needDb(), text);
}
