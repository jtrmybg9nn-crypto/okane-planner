import { ctx, data } from '../../state/store';
import { balanceAtEndOf } from '../../domain/balance';
import { computeReview } from '../../domain/review';
import type { Period, ReviewResult } from '../../domain/types';

/** computeReview on the live data for `period`. */
export function liveReview(period: Period): ReviewResult {
  const c = ctx.value!;
  const d = data.value;
  return computeReview({
    ctx: c, txns: d.txns, categories: d.categories, period,
    balanceAtEndOf: (m) => balanceAtEndOf(c.settings, d.txns, m),
  });
}
