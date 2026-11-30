import { formatYen } from '../../domain/money';

/** 繰越 / 取り戻し line for a non-zero adjustment (R17). */
export const adjustmentLine = (a: number): string =>
  a > 0 ? `繰越 +${formatYen(a)}` : `取り戻し ${formatYen(a)}`;
