import { addMonths, monthRange, ymOf } from './month';
import { splitEvenly } from './money';
import { countedPeriod, nextPeriod } from './periods';
import { allocationsFor, dailySpent, planTotal, spentByCategory } from './plan';
import { matchPayments } from './payments';
import { dueMonths } from './sinkingFund';
import type {
  Adjustment, Category, Period, PlanContext, ReviewChoice, ReviewResult, Txn, YM,
} from './types';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function computeReview(args: {
  ctx: PlanContext; txns: Txn[]; categories: Category[]; period: Period;
  balanceAtEndOf: (m: YM) => number;
}): ReviewResult {
  const { ctx, txns, categories, balanceAtEndOf } = args;
  const period = countedPeriod(args.period, ctx.settings.startDate);
  const months = monthRange(period.start, period.end);
  const inPeriod = txns.filter(t => {
    const m = ymOf(t.date);
    return m >= period.start && m <= period.end;
  });

  const planTotalSum = sum(months.map(m => planTotal(ctx, m)));
  const actualTotal = sum(months.map(m => dailySpent(txns, m)));
  const spent = months.map(m => spentByCategory(txns, m));
  const allocs = months.map(m => allocationsFor(ctx, m));

  const byCategory = [...categories]
    .sort((a, b) => a.order - b.order)
    .map(cat => {
      const actual = sum(spent.map(s => s[cat.id] ?? 0));
      const row: ReviewResult['byCategory'][number] = { categoryId: cat.id, actual };
      if (allocs.some(a => cat.id in a)) {
        const plan = sum(allocs.map(a => a[cat.id] ?? 0));
        row.plan = plan;
        if (plan > 0) row.rate = actual / plan;
      }
      return row;
    });

  const unknownIds = new Set(categories.filter(c => c.system === 'unknown').map(c => c.id));
  const unknownTotal = sum(spent.map(s => sum(Object.entries(s).filter(([id]) => unknownIds.has(id)).map(([, v]) => v))));

  const planned: ReviewResult['planned'] = [];
  for (const pe of ctx.plannedExpenses) {
    const due = dueMonths(pe, period.start, period.end);
    if (due.length === 0) continue;
    const matched = matchPayments(pe, txns, ymOf(ctx.settings.startDate));
    planned.push({
      plannedExpenseId: pe.id, name: pe.name, dueMonth: due[0], planned: pe.amount * due.length,
      paid: sum(due.map(m => matched.get(m) ?? 0)),
    });
  }

  return {
    planTotal: planTotalSum, actualTotal, diff: planTotalSum - actualTotal,
    income: sum(inPeriod.filter(t => t.kind === 'income').map(t => t.amount)),
    expense: sum(inPeriod.filter(t => t.kind === 'expense').map(t => t.amount)),
    openingBalance: balanceAtEndOf(addMonths(period.start, -1)),
    closingBalance: balanceAtEndOf(period.end),
    byCategory, unknownTotal, planned,
  };
}

export function adjustmentsFromChoice(
  period: Period, diff: number, choice: ReviewChoice,
): Omit<Adjustment, 'id'>[] {
  if (!((choice === 'carry' && diff > 0) || (choice === 'recover' && diff < 0))) return [];
  const months = monthRange(nextPeriod(period).start, nextPeriod(period).end);
  const parts = splitEvenly(diff, months.length);
  return months.map((month, i) => ({ sourcePeriodStart: period.start, month, amount: parts[i] }));
}
