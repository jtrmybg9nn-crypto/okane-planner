import { addMonths, addMonthsToDate, daysBetween, monthsBetween, ymOf } from './month';
import { dueMonths } from './sinkingFund';
import type { ISODate, PlannedExpense, Txn, YM } from './types';

const dueDateOf = (pe: PlannedExpense, m: YM): ISODate => {
  const s = pe.schedule;
  return s.type === 'once' ? s.dueDate : addMonthsToDate(s.firstDueDate, monthsBetween(ymOf(s.firstDueDate), m));
};

const byDate = (a: Txn, b: Txn) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Which occurrence each linked payment goes to (R32-R34). Occurrences start at the start date's month;
 * the horizon depends only on the expense and its payments.
 * 1. A payment whose `forMonth` is an occurrence goes whole to exactly that one (processed first).
 * 2. Others, in date order (R33): an open occurrence due earlier in the payment's own month (on or after
 *    the start date) first; else the open occurrence nearest in days (earlier on a tie); when all are
 *    covered, the covered occurrence of its own month; else unmatched.
 */
function assign(pe: PlannedExpense, payments: Txn[], startDate: ISODate): Map<string, YM | undefined> {
  const targets = new Map<string, YM | undefined>();
  if (payments.length === 0) return targets;
  const sorted = [...payments].sort(byDate);
  const latestPay = ymOf(sorted[sorted.length - 1].date);
  const forMonths = sorted.map((t) => t.forMonth).filter((m): m is YM => m !== undefined);
  const latest = forMonths.reduce((a, m) => (m > a ? m : a), latestPay);
  const s = pe.schedule;
  let horizon: YM;
  if (s.type === 'once') {
    const due = ymOf(s.dueDate);
    horizon = latest > due ? latest : due;
  } else {
    const first = ymOf(s.firstDueDate);
    horizon = addMonths(latest > first ? latest : first, (sorted.length + 1) * Math.max(1, s.intervalMonths));
  }
  const occ = dueMonths(pe, ymOf(startDate), horizon).map((m) => ({ m, due: dueDateOf(pe, m) }));
  const covered = new Map<YM, number>();
  const add = (p: Txn, m: YM) => { covered.set(m, (covered.get(m) ?? 0) + p.amount); targets.set(p.id, m); };
  const nearest = (date: ISODate, list: typeof occ) => {
    let best: (typeof occ)[number] | undefined;
    let bestDist = Infinity;
    for (const o of list) {
      const d = Math.abs(daysBetween(o.due, date));
      if (d < bestDist) { best = o; bestDist = d; }
    }
    return best;
  };
  const isOcc = (m: YM | undefined) => m !== undefined && occ.some((o) => o.m === m);
  for (const p of sorted) if (isOcc(p.forMonth)) add(p, p.forMonth!);
  for (const p of sorted) {
    if (isOcc(p.forMonth)) continue;
    const pm = ymOf(p.date);
    const open = occ.filter((o) => (covered.get(o.m) ?? 0) < pe.amount);
    const target = open.find((o) => o.m === pm && o.due <= p.date && o.due >= startDate)
      ?? (open.length > 0 ? nearest(p.date, open) : occ.find((o) => o.m === pm));
    if (target) add(p, target.m); else targets.set(p.id, undefined);
  }
  return targets;
}

/** Matched amount per occurrence month (only months that got a payment). */
export function matchPayments(pe: PlannedExpense, txns: Txn[], startDate: ISODate): Map<YM, number> {
  const payments = txns.filter((t) => t.plannedExpenseId === pe.id);
  const out = new Map<YM, number>();
  const targets = assign(pe, payments, startDate);
  for (const p of payments) {
    const m = targets.get(p.id);
    if (m !== undefined) out.set(m, (out.get(m) ?? 0) + p.amount);
  }
  return out;
}

/** The occurrence a new payment dated `date` would get, given the existing payments (the form's default). */
export function suggestOccurrence(pe: PlannedExpense, txns: Txn[], startDate: ISODate, date: ISODate): YM | undefined {
  const probe: Txn = {
    id: '\uffff-suggest', date, kind: 'expense', amount: pe.amount, plannedExpenseId: pe.id, method: 'cash', source: 'manual',
  };
  return assign(pe, [...txns.filter((t) => t.plannedExpenseId === pe.id), probe], startDate).get(probe.id);
}
