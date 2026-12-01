import { computed, signal } from '@preact/signals';
import { deleteItem, loadAll, putItem, putMany, type AppDb, type StoreName } from '../db/db';
import { restoreFromText } from '../db/backup';
import { allowanceWindowOpen, currentBalance, isLatestAllowance } from '../domain/balance';
import { defaultCategories, defaultSettings, newId } from '../domain/defaults';
import { addMonths, addMonthsToDate, todayLocal, ymOf } from '../domain/month';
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

// Every exported op runs through one promise chain so ops never interleave and always
// read fresh state. A failed op does not break the chain.
let chain: Promise<unknown> = Promise.resolve();
function serial<A extends unknown[], R>(fn: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
  return (...a) => {
    const p = chain.then(() => fn(...a));
    chain = p.catch(() => undefined);
    return p;
  };
}

export async function initStore(d: AppDb): Promise<void> {
  db = d;
  data.value = await loadAll(d);
}

async function completeOnboardingOp(i: {
  startBalance: number; nextDate: ISODate; amount: number; intervalMonths: number;
}): Promise<void> {
  needDb();
  const settings: Settings = {
    ...defaultSettings(i.startBalance, today.value, i.nextDate),
    income: { amount: i.amount, intervalMonths: i.intervalMonths, nextDate: i.nextDate },
    monthlyTarget: Math.floor(i.amount / i.intervalMonths),
  };
  const categories = defaultCategories();
  await putMany(needDb(), [
    { store: 'settings', value: settings },
    ...categories.map((value) => ({ store: 'categories' as const, value })),
  ]);
  patch({ settings, categories });
}

async function addTxnOp(t: Omit<Txn, 'id'>): Promise<Txn> {
  const txn: Txn = { ...t, id: newId() };
  await put('txns', txn);
  patch({ txns: [...data.value.txns, txn] });
  return txn;
}

async function updateTxnOp(t: Txn): Promise<void> {
  await put('txns', t);
  patch({ txns: upsert(data.value.txns, t, (x) => x.id === t.id) });
}

async function deleteTxnOp(id: string): Promise<void> {
  const d = needDb();
  const txn = data.value.txns.find((t) => t.id === id);
  const s = data.value.settings;
  if (txn && s && isLatestAllowance(data.value.txns, txn)) {
    // Deleting the latest allowance record also moves the next allowance date back (R25).
    const back: Settings = {
      ...s, income: { ...s.income, nextDate: addMonthsToDate(s.income.nextDate, -s.income.intervalMonths) },
    };
    await putMany(d, [{ store: 'settings', value: back }], [{ store: 'txns', key: id }]);
    patch({ txns: data.value.txns.filter((t) => t.id !== id), settings: back });
    return;
  }
  await deleteItem(d, 'txns', id);
  patch({ txns: data.value.txns.filter((t) => t.id !== id) });
}

async function receiveAllowanceOp(opts: { date?: ISODate; amount?: number; memo?: string } = {}): Promise<void> {
  const s = needSettings();
  if (!allowanceWindowOpen(s.income, today.value)) return; // too early for this cycle
  const txn: Txn = {
    id: newId(), date: opts.date ?? today.value, kind: 'income', amount: opts.amount ?? s.income.amount,
    method: 'cash', source: 'allowance', ...(opts.memo ? { memo: opts.memo } : {}),
  };
  const next: Settings = {
    ...s, income: { ...s.income, nextDate: addMonthsToDate(s.income.nextDate, s.income.intervalMonths) },
  };
  await putMany(needDb(), [{ store: 'txns', value: txn }, { store: 'settings', value: next }]);
  patch({ txns: [...data.value.txns, txn], settings: next });
}

async function savePlannedExpenseOp(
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

async function deletePlannedExpenseOp(id: string): Promise<void> {
  // Archive instead of delete (R23): past months keep their plan, future ones drop it.
  const pe = data.value.plannedExpenses.find((p) => p.id === id);
  if (!pe) throw new Error('planned expense not found');
  const month = ymOf(today.value);
  const last = addMonths(month, -1);
  const fund = pe.fund
    .filter((s) => s.from < month)
    .map((s) => (s.to === undefined || s.to >= month ? { ...s, to: last } : s));
  const archived: PlannedExpense = { ...pe, fund, archivedFrom: month };
  await put('plannedExpenses', archived);
  patch({ plannedExpenses: upsert(data.value.plannedExpenses, archived, (x) => x.id === id) });
}

async function saveMonthPlanOp(p: MonthPlan): Promise<void> {
  await put('monthPlans', p);
  patch({ monthPlans: upsert(data.value.monthPlans, p, (x) => x.month === p.month) });
}

async function setMonthPlansOp(plans: MonthPlan[]): Promise<void> {
  const keep = new Set(plans.map((p) => p.month));
  await putMany(
    needDb(),
    plans.map((value) => ({ store: 'monthPlans' as const, value })),
    data.value.monthPlans.filter((p) => !keep.has(p.month)).map((p) => ({ store: 'monthPlans' as const, key: p.month })),
  );
  patch({ monthPlans: [...plans] });
}

async function saveReviewOp(r: Review, adjustments: Omit<Adjustment, 'id'>[]): Promise<void> {
  const adj: Adjustment[] = adjustments.map((a) => ({ ...a, id: newId() }));
  await putMany(needDb(), [
    { store: 'reviews', value: r },
    ...adj.map((value) => ({ store: 'adjustments' as const, value })),
  ]);
  patch({
    reviews: upsert(data.value.reviews, r, (x) => x.period.start === r.period.start),
    adjustments: [...data.value.adjustments, ...adj],
  });
}

async function saveGoalOp(g: Goal | null): Promise<void> {
  if (g) await put('goal', g);
  else await deleteItem(needDb(), 'goal', 'main');
  patch({ goal: g });
}

async function saveSettingsOp(input: Settings): Promise<void> {
  const stored = data.value.settings;
  let s = input;
  if (stored) {
    if (input.monthlyTarget !== stored.monthlyTarget) {
      // A new 月の目安 applies from this month on; earlier months keep the target they had (R23).
      const month = ymOf(today.value);
      const base = stored.targetHistory ?? [{ from: ymOf(stored.startDate), amount: stored.monthlyTarget }];
      s = { ...input, targetHistory: [...base.filter((e) => e.from < month), { from: month, amount: input.monthlyTarget }] };
    } else if (stored.targetHistory) {
      s = { ...input, targetHistory: stored.targetHistory };
    }
  }
  await put('settings', s);
  patch({ settings: s });
}

async function saveCategoriesOp(cs: Category[]): Promise<void> {
  await putMany(needDb(), cs.map((value) => ({ store: 'categories' as const, value })));
  patch({
    categories: cs.reduce((list, c) => upsert(list, c, (x) => x.id === c.id), data.value.categories),
  });
}

async function deleteCategoryOp(id: string): Promise<number> {
  const d = needDb();
  const cats = data.value.categories;
  const cat = cats.find((c) => c.id === id);
  if (!cat) throw new Error('category not found');
  if (cat.system) throw new Error('system category cannot be deleted');
  const other = cats.find((c) => c.system === 'other');
  if (!other) throw new Error('other category is missing');
  const moved = data.value.txns.filter((t) => t.categoryId === id).map((t) => ({ ...t, categoryId: other.id }));
  const plans = data.value.monthPlans
    .filter((p) => id in p.allocations)
    .map((p) => {
      const { [id]: _gone, ...allocations } = p.allocations;
      return { ...p, allocations };
    });
  await putMany(
    d,
    [
      ...moved.map((value) => ({ store: 'txns' as const, value })),
      ...plans.map((value) => ({ store: 'monthPlans' as const, value })),
    ],
    [{ store: 'categories', key: id }],
  );
  const movedIds = new Set(moved.map((t) => t.id));
  const planByMonth = new Map(plans.map((p) => [p.month, p]));
  patch({
    categories: cats.filter((c) => c.id !== id),
    txns: data.value.txns.map((t) => (movedIds.has(t.id) ? { ...t, categoryId: other.id } : t)),
    monthPlans: data.value.monthPlans.map((p) => planByMonth.get(p.month) ?? p),
  });
  return moved.length;
}

async function doReconcileOp(actual: { cash: number; bank: number; paypay: number }): Promise<string> {
  const s = needSettings();
  const unknown = data.value.categories.find((c) => c.system === 'unknown');
  if (!unknown) throw new Error('unknown category is missing');
  const r = reconcile({
    recorded: currentBalance(s, data.value.txns), actual, unknownCategoryId: unknown.id, today: today.value,
  });
  if (r.txn) await addTxnOp(r.txn);
  return r.message;
}

async function markBackedUpOp(now: Date): Promise<void> {
  await saveSettingsOp({ ...needSettings(), lastBackupAt: now.toISOString() });
}

async function restoreOp(text: string): Promise<void> {
  data.value = await restoreFromText(needDb(), text);
}

export const completeOnboarding = serial(completeOnboardingOp);
export const addTxn = serial(addTxnOp);
export const updateTxn = serial(updateTxnOp);
export const deleteTxn = serial(deleteTxnOp);
export const receiveAllowance = serial(receiveAllowanceOp);
export const savePlannedExpense = serial(savePlannedExpenseOp);
export const deletePlannedExpense = serial(deletePlannedExpenseOp);
export const saveMonthPlan = serial(saveMonthPlanOp);
export const setMonthPlans = serial(setMonthPlansOp);
export const saveReview = serial(saveReviewOp);
export const saveGoal = serial(saveGoalOp);
export const saveSettings = serial(saveSettingsOp);
export const saveCategories = serial(saveCategoriesOp);
export const deleteCategory = serial(deleteCategoryOp);
export const doReconcile = serial(doReconcileOp);
export const markBackedUp = serial(markBackedUpOp);
export const restore = serial(restoreOp);
