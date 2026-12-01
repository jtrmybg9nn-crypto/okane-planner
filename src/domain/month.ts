import type { YM, ISODate } from './types';

const p2 = (n: number) => String(n).padStart(2, '0');

function parts(ym: YM): [number, number] {
  const [y, m] = ym.split('-').map(Number);
  return [y, m];
}

function toYM(y: number, m0: number): YM {
  // m0: 0-based month index, may be out of range
  const total = y * 12 + m0;
  const yy = Math.floor(total / 12);
  return `${yy}-${p2(total - yy * 12 + 1)}`;
}

export function ymOf(d: ISODate): YM {
  return d.slice(0, 7);
}

export function addMonths(ym: YM, n: number): YM {
  const [y, m] = parts(ym);
  return toYM(y, m - 1 + n);
}

/** b − a, in months */
export function monthsBetween(a: YM, b: YM): number {
  const [ay, am] = parts(a);
  const [by, bm] = parts(b);
  return (by - ay) * 12 + (bm - am);
}

/** inclusive on both ends; [] when to < from */
export function monthRange(from: YM, to: YM): YM[] {
  const n = monthsBetween(from, to);
  const out: YM[] = [];
  for (let i = 0; i <= n; i++) out.push(addMonths(from, i));
  return out;
}

/** Fiscal year starts in April: 2027-03 belongs to 2026. */
export function fiscalYearOf(ym: YM): number {
  const [y, m] = parts(ym);
  return m >= 4 ? y : y - 1;
}

export function fiscalMonths(fy: number): YM[] {
  return monthRange(`${fy}-04`, `${fy + 1}-03`);
}

/** Device-local date. Never use toISOString() (it shifts to UTC). */
export function todayLocal(now: Date = new Date()): ISODate {
  return `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
}

export function endOfMonthDate(ym: YM): ISODate {
  const [y, m] = parts(ym);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${p2(last)}`;
}

/** Same day of month, clamped to the target month's last day. */
export function addMonthsToDate(d: ISODate, n: number): ISODate {
  const target = addMonths(ymOf(d), n);
  const day = Math.min(Number(d.slice(8, 10)), Number(endOfMonthDate(target).slice(8, 10)));
  return `${target}-${p2(day)}`;
}

/** Whole calendar days from a to b (b − a). UTC math on Y/M/D so DST never matters. */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = (d: ISODate) => {
    const [y, m, day] = d.split('-').map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** The date `n` days after `d` (UTC math on Y/M/D, so DST never matters). */
export function addDays(d: ISODate, n: number): ISODate {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, day + n));
  return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`;
}
