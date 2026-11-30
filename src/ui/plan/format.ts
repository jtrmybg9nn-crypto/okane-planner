import { formatYen } from '../../domain/money';

/** 繰越 / 取り戻し line for a non-zero adjustment (R17). */
export const adjustmentLine = (a: number): string =>
  a > 0 ? `繰越 +${formatYen(a)}` : `取り戻し ${formatYen(a)}`;

/** `2027-02` -> `2027年2月` */
export const formatYM = (ym: string): string => {
  const [y, m] = ym.split('-');
  return `${y}年${Number(m)}月`;
};
