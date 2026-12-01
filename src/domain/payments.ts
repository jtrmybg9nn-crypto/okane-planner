import { monthsBetween, ymOf } from './month';
import { dueMonths } from './sinkingFund';
import type { PlannedExpense, Txn, YM } from './types';

/**
 * Match one planned expense's linked payments to its due occurrences (R24).
 * Payments go in date (then id) order, each to the not-yet-matched occurrence whose month is
 * nearest the payment month; ties go to the earlier occurrence. Returns the matched amount
 * per occurrence month; an occurrence that is a key of the map counts as paid.
 */
export function matchPayments(pe: PlannedExpense, txns: Txn[], lastMonth: YM): Map<YM, number> {
  const payments = txns
    .filter((t) => t.plannedExpenseId === pe.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out = new Map<YM, number>();
  if (payments.length === 0) return out;
  const latest = ymOf(payments[payments.length - 1].date);
  const horizon = latest > lastMonth ? latest : lastMonth;
  const free = dueMonths(pe, '0000-01', horizon);
  for (const p of payments) {
    const pm = ymOf(p.date);
    let best = -1;
    let bestDist = Infinity;
    free.forEach((m, i) => {
      const d = Math.abs(monthsBetween(pm, m));
      if (d < bestDist) { best = i; bestDist = d; }
    });
    if (best < 0) break;
    const [m] = free.splice(best, 1);
    out.set(m, (out.get(m) ?? 0) + p.amount);
  }
  return out;
}
