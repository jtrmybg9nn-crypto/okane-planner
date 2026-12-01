import { formatYen } from '../../domain/money';
import type { Period } from '../../domain/types';

/** 繰越 / 取り戻し line for a non-zero adjustment (R17). */
export const adjustmentLine = (a: number): string =>
  a > 0 ? `繰越 +${formatYen(a)}` : `取り戻し ${formatYen(a)}`;

/** `2027-02` -> `2027年2月` */
export const formatYM = (ym: string): string => {
  const [y, m] = ym.split('-');
  return `${y}年${Number(m)}月`;
};

const monthNum = (ym: string): number => Number(ym.split('-')[1]);

/** `12〜1月`; a one-month period is `12月`. */
export const periodLabel = (p: Period): string =>
  p.start === p.end ? `${monthNum(p.start)}月` : `${monthNum(p.start)}〜${monthNum(p.end)}月`;

/** `2026年12月〜2027年1月`; a one-month period is `2026年12月`. */
export const periodLabelLong = (p: Period): string =>
  p.start === p.end ? formatYM(p.start) : `${formatYM(p.start)}〜${formatYM(p.end)}`;

/** `2026-12-25` -> `2026年12月25日` */
export const formatDateJa = (d: string): string => {
  const [y, m, day] = d.split('-');
  return `${y}年${Number(m)}月${Number(day)}日`;
};
