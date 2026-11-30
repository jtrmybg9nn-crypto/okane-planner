import { addMonths, fiscalMonths, fiscalYearOf, ymOf } from './month';
import { freeAmount } from './sinkingFund';
import type { MonthPlan, PlanContext, Txn, YM } from './types';

const planOf = (ctx: PlanContext, month: YM): MonthPlan | undefined =>
  ctx.monthPlans.find(p => p.month === month);

export function basePlanTotal(ctx: PlanContext, month: YM): number {
  return planOf(ctx, month)?.total ?? freeAmount(ctx.settings, ctx.plannedExpenses, month);
}

export function adjustmentFor(ctx: PlanContext, month: YM): number {
  return ctx.adjustments.filter(a => a.month === month).reduce((s, a) => s + a.amount, 0);
}

export function planTotal(ctx: PlanContext, month: YM): number {
  return basePlanTotal(ctx, month) + adjustmentFor(ctx, month);
}

export function allocationsFor(ctx: PlanContext, month: YM): Record<string, number> {
  return planOf(ctx, month)?.allocations ?? {};
}

export function unallocated(ctx: PlanContext, month: YM): number {
  const sum = Object.values(allocationsFor(ctx, month)).reduce((s, v) => s + v, 0);
  return planTotal(ctx, month) - sum;
}

/** How far the base plan exceeds the free amount (carry-overs excluded). */
export function overFree(ctx: PlanContext, month: YM): number {
  return Math.max(0, basePlanTotal(ctx, month) - freeAmount(ctx.settings, ctx.plannedExpenses, month));
}

export function dailyTxns(txns: Txn[], month: YM): Txn[] {
  return txns.filter(t => t.kind === 'expense' && !t.plannedExpenseId && ymOf(t.date) === month);
}

export function dailySpent(txns: Txn[], month: YM): number {
  return dailyTxns(txns, month).reduce((s, t) => s + t.amount, 0);
}

export function spentByCategory(txns: Txn[], month: YM): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of dailyTxns(txns, month)) {
    if (t.categoryId === undefined) continue;
    out[t.categoryId] = (out[t.categoryId] ?? 0) + t.amount;
  }
  return out;
}

export function remainingThisMonth(ctx: PlanContext, txns: Txn[], month: YM): number {
  return planTotal(ctx, month) - dailySpent(txns, month);
}

const clonePlan = (p: MonthPlan, month: YM = p.month): MonthPlan => ({
  ...p, month, allocations: { ...p.allocations },
});
const byMonth = (a: MonthPlan, b: MonthPlan) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0);

export function copyMonthForward(plans: MonthPlan[], from: YM): MonthPlan[] {
  const src = plans.find(p => p.month === from);
  const last = fiscalMonths(fiscalYearOf(from))[11];
  const targets = new Set<YM>();
  for (let m = addMonths(from, 1); m <= last; m = addMonths(m, 1)) targets.add(m);
  const out = plans.filter(p => !targets.has(p.month)).map(p => clonePlan(p));
  for (const m of targets) {
    out.push(src ? clonePlan(src, m) : { month: m, allocations: {} });
  }
  return out.sort(byMonth);
}

export function copyFiscalYear(plans: MonthPlan[], fromFy: number, toFy: number): MonthPlan[] {
  const shift = 12 * (toFy - fromFy);
  const copies = plans
    .filter(p => fiscalYearOf(p.month) === fromFy)
    .map(p => clonePlan(p, addMonths(p.month, shift)));
  const replaced = new Set(copies.map(p => p.month));
  const kept = plans.filter(p => !replaced.has(p.month)).map(p => clonePlan(p));
  return [...kept, ...copies].sort(byMonth);
}
