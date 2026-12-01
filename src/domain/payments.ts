import { addMonths, addMonthsToDate, daysBetween, monthsBetween, ymOf } from './month';
import { dueMonths } from './sinkingFund';
import type { ISODate, PlannedExpense, Txn, YM } from './types';

const dueDateOf = (pe: PlannedExpense, m: YM): ISODate => {
  const s = pe.schedule;
  return s.type === 'once' ? s.dueDate : addMonthsToDate(s.firstDueDate, monthsBetween(ymOf(s.firstDueDate), m));
};

/**
 * Match one planned expense's linked payments to its due occurrences (R32).
 * Occurrences start at the start date's month; the horizon depends only on the expense and its payments.
 * Payments go in date (then id) order, each whole to the occurrence whose due date is nearest in
 * days among those not yet fully covered (earlier on a tie); when all are covered, to the covered
 * occurrence of its own month, else it stays unmatched. A not-yet-covered occurrence due earlier in the
 * payment's own month (on or after the start date) takes the payment first (R33). Returns the matched amount per occurrence month (only months that got a payment).
 */
export function matchPayments(pe: PlannedExpense, txns: Txn[], startDate: ISODate): Map<YM, number> {
  const startMonth = ymOf(startDate);
  const payments = txns
    .filter((t) => t.plannedExpenseId === pe.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out = new Map<YM, number>();
  if (payments.length === 0) return out;
  const latest = ymOf(payments[payments.length - 1].date);
  const s = pe.schedule;
  let horizon: YM;
  if (s.type === 'once') {
    const due = ymOf(s.dueDate);
    horizon = latest > due ? latest : due;
  } else {
    const first = ymOf(s.firstDueDate);
    horizon = addMonths(latest > first ? latest : first, (payments.length + 1) * Math.max(1, s.intervalMonths));
  }
  const occ = dueMonths(pe, startMonth, horizon).map((m) => ({ m, due: dueDateOf(pe, m) }));
  const nearest = (date: ISODate, list: typeof occ) => {
    let best: (typeof occ)[number] | undefined;
    let bestDist = Infinity;
    for (const o of list) {
      const d = Math.abs(daysBetween(o.due, date));
      if (d < bestDist) { best = o; bestDist = d; }
    }
    return best;
  };
  for (const p of payments) {
    const pm = ymOf(p.date);
    const open = occ.filter((o) => (out.get(o.m) ?? 0) < pe.amount);
    // R33: a bill falling due earlier in the payment's own month (and recordable) takes it first.
    const target = open.find((o) => o.m === pm && o.due <= p.date && o.due >= startDate)
      ?? (open.length > 0 ? nearest(p.date, open) : occ.find((o) => o.m === pm));
    if (!target) continue;
    out.set(target.m, (out.get(target.m) ?? 0) + p.amount);
  }
  return out;
}
