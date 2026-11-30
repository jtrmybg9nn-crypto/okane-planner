import { addMonths, monthsBetween, ymOf } from './month';
import type { IncomeSettings, ISODate, Period, Review, YM } from './types';

/** The planning period containing `month`, anchored on the next income date. */
export function periodOf(income: IncomeSettings, month: YM): Period {
  const k = income.intervalMonths;
  const anchor = ymOf(income.nextDate);
  const start = addMonths(anchor, k * Math.floor(monthsBetween(anchor, month) / k));
  return { start, end: addMonths(start, k - 1) };
}

/** Same length as `p`, starting the month after `p.end`. */
export function nextPeriod(p: Period): Period {
  const len = monthsBetween(p.start, p.end) + 1;
  const start = addMonths(p.end, 1);
  return { start, end: addMonths(start, len - 1) };
}

const overlaps = (a: Period, b: Period) => a.start <= b.end && b.start <= a.end;

/** Finished periods (from the start-date month) that have no saved review overlapping them, oldest first. */
export function pendingReviews(
  income: IncomeSettings, startDate: ISODate, reviews: Review[], today: ISODate,
): Period[] {
  const thisMonth = ymOf(today);
  const out: Period[] = [];
  for (let p = periodOf(income, ymOf(startDate)); p.end < thisMonth; p = nextPeriod(p)) {
    if (!reviews.some(r => overlaps(r.period, p))) out.push(p);
  }
  return out;
}
