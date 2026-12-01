import { allowanceReceived, balanceAtEndOf, currentBalance, isAllowanceMonth } from './balance';
import { addMonths, monthRange, monthsBetween, ymOf } from './month';
import { periodOf } from './periods';
import { planTotal, remainingThisMonth } from './plan';
import { matchPayments } from './payments';
import { dueMonths } from './sinkingFund';
import type { AppData, Goal, ISODate, PlanContext, PlannedExpense, Settings, Txn, YM } from './types';

export interface ForecastRow {
  month: YM;
  kind: 'actual' | 'current' | 'plan';
  balance: number;
  income: number;
  spending: number;
  plannedPayments: { name: string; amount: number }[];
  periodStart: boolean;
}

export function forecastMonths(years: number, goal: Goal | null, today: ISODate): number {
  const base = 12 * years;
  if (!goal) return base;
  return Math.max(base, monthsBetween(ymOf(today), goal.month) + 1);
}

const inMonth = (txns: Txn[], month: YM) => txns.filter(t => ymOf(t.date) === month);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const dueIn = (pes: PlannedExpense[], month: YM) =>
  pes.filter(pe => dueMonths(pe, month, month).length > 0);

export function forecast(args: {
  data: AppData & { settings: Settings }; today: ISODate; months: number;
}): ForecastRow[] {
  const { data, today, months } = args;
  const { settings, txns, plannedExpenses } = data;
  const ctx: PlanContext = {
    settings, plannedExpenses, monthPlans: data.monthPlans, adjustments: data.adjustments,
  };
  const current = ymOf(today);
  const first = ymOf(settings.startDate) < current ? ymOf(settings.startDate) : current;
  const last = addMonths(current, months - 1);
  const rows: ForecastRow[] = [];
  const matched = new Map(plannedExpenses.map(pe => [pe.id, matchPayments(pe, txns, ymOf(settings.startDate))]));
  const remainder = (pe: PlannedExpense, month: YM) =>
    Math.max(0, pe.amount - (matched.get(pe.id)!.get(month) ?? 0));
  const owing = (pes: PlannedExpense[], month: YM) =>
    pes.filter(pe => remainder(pe, month) > 0).map(pe => ({ name: pe.name, amount: remainder(pe, month) }));

  for (const month of monthRange(first, last)) {
    const periodStart = periodOf(settings.income, month).start === month;
    const monthTxns = inMonth(txns, month);
    const recordedIncome = sum(monthTxns.filter(t => t.kind === 'income').map(t => t.amount));
    const recordedExpense = sum(monthTxns.filter(t => t.kind === 'expense').map(t => t.amount));
    const allowance = isAllowanceMonth(settings.income, month) ? settings.income.amount : 0;
    const due = dueIn(plannedExpenses, month);

    if (month < current) {
      const planned = monthTxns.flatMap(t => {
        if (t.kind !== 'expense' || !t.plannedExpenseId) return [];
        const pe = plannedExpenses.find(p => p.id === t.plannedExpenseId);
        return [{ name: pe?.name ?? '予定出費', amount: t.amount }];
      });
      rows.push({
        month, kind: 'actual', balance: balanceAtEndOf(settings, txns, month),
        income: recordedIncome, spending: recordedExpense, plannedPayments: planned, periodStart,
      });
    } else if (month === current) {
      const pendingAllowance = allowance > 0 && !allowanceReceived(txns, month) ? allowance : 0;
      const remaining = Math.max(0, remainingThisMonth(ctx, txns, month));
      const unpaid = sum(due.map(pe => remainder(pe, month)));
      rows.push({
        month, kind: 'current',
        balance: currentBalance(settings, txns) + pendingAllowance - remaining - unpaid,
        income: recordedIncome + pendingAllowance,
        spending: recordedExpense + remaining + unpaid,
        plannedPayments: due.map(pe => ({ name: pe.name, amount: pe.amount })),
        periodStart,
      });
    } else {
      const owed = owing(due, month);
      const spending = planTotal(ctx, month) + sum(owed.map(o => o.amount));
      rows.push({
        month, kind: 'plan', balance: rows[rows.length - 1].balance + allowance - spending,
        income: allowance, spending,
        plannedPayments: owed,
        periodStart,
      });
    }
  }
  return rows;
}
