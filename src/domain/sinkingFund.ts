import { addMonths, monthsBetween, ymOf } from './month';
import { ceilDiv } from './money';
import type { FundSegment, PlannedExpense, Schedule, Settings, YM } from './types';

export function createFund(amount: number, schedule: Schedule, registeredMonth: YM): FundSegment[] {
  if (schedule.type === 'recurring') {
    return [{ from: registeredMonth, monthly: ceilDiv(amount, schedule.intervalMonths) }];
  }
  const to = ymOf(schedule.dueDate);
  const n = monthsBetween(registeredMonth, to) + 1;
  if (n <= 0) return [];
  return [{ from: registeredMonth, to, monthly: ceilDiv(amount, n) }];
}

export function rescheduleFund(
  pe: PlannedExpense,
  next: { amount: number; schedule: Schedule },
  editMonth: YM,
): FundSegment[] {
  const cut = addMonths(editMonth, -1);
  const kept: FundSegment[] = [];
  let saved = 0;
  for (const s of pe.fund) {
    if (s.from >= editMonth) continue;
    const to = s.to !== undefined && s.to < cut ? s.to : cut;
    kept.push({ from: s.from, to, monthly: s.monthly });
    saved += s.monthly * (monthsBetween(s.from, to) + 1);
  }
  if (next.schedule.type === 'recurring') {
    kept.push({ from: editMonth, monthly: ceilDiv(next.amount, next.schedule.intervalMonths) });
    return kept;
  }
  const due = ymOf(next.schedule.dueDate);
  const n = monthsBetween(editMonth, due) + 1;
  const remaining = next.amount - saved;
  if (n > 0 && remaining > 0) {
    kept.push({ from: editMonth, to: due, monthly: ceilDiv(remaining, n) });
  }
  return kept;
}

export function contributionFor(pe: PlannedExpense, month: YM): number {
  let sum = 0;
  for (const s of pe.fund) {
    if (s.from <= month && (s.to === undefined || month <= s.to)) sum += s.monthly;
  }
  return sum;
}

export function sinkingTotal(pes: PlannedExpense[], month: YM): number {
  return pes.reduce((a, pe) => a + contributionFor(pe, month), 0);
}

export function dueMonths(pe: PlannedExpense, from: YM, to: YM): YM[] {
  const s = pe.schedule;
  const end = pe.archivedFrom !== undefined && addMonths(pe.archivedFrom, -1) < to ? addMonths(pe.archivedFrom, -1) : to;
  if (s.type === 'once') {
    const m = ymOf(s.dueDate);
    return m >= from && m <= end ? [m] : [];
  }
  if (s.intervalMonths <= 0) return [];
  const out: YM[] = [];
  const first = ymOf(s.firstDueDate);
  for (let m = first; m <= end; m = addMonths(m, s.intervalMonths)) {
    if (m >= from) out.push(m);
  }
  return out;
}

/** The monthly target in force for `month` (R23). */
export function targetFor(settings: Settings, month: YM): number {
  const h = settings.targetHistory;
  if (!h || h.length === 0) return settings.monthlyTarget;
  let amount = h[0].amount;
  for (const e of h) if (e.from <= month) amount = e.amount;
  return amount;
}

export function freeAmount(settings: Settings, pes: PlannedExpense[], month: YM): number {
  return targetFor(settings, month) - sinkingTotal(pes, month);
}
