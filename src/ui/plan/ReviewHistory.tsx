import { useState } from 'preact/hooks';
import { data } from '../../state/store';
import { formatYen } from '../../domain/money';
import { countedPeriod } from '../../domain/periods';
import { Sheet } from '../Sheet';
import { periodLabel, periodLabelLong } from './format';
import { liveReview } from './reviewResult';
import { ReviewSummary } from './ReviewSummary';
import type { Review, ReviewChoice } from '../../domain/types';

const CHOICE_LABEL: Record<ReviewChoice, string> = {
  save: '貯金に回す', carry: '次の期に繰り越す', accept: 'そのまま受け入れる', recover: '次の期で取り戻す',
};

const diffText = (diff: number): string =>
  diff > 0 ? `余り ${formatYen(diff)}` : diff < 0 ? `超過 ${formatYen(-diff)}` : '計画どおり';

export function ReviewHistory() {
  const [open, setOpen] = useState<string | null>(null);
  const reviews = [...data.value.reviews].sort((a, b) => (a.period.start < b.period.start ? 1 : -1));
  const selected = reviews.find((r) => r.period.start === open);

  return (
    <section class="review-history">
      <h2 class="section-title">これまでの振り返り</h2>
      {reviews.length === 0 && <p class="muted">まだ振り返りはありません</p>}
      {reviews.map((r) => {
        const diff = liveReview(r.period).diff;
        return (
          <button key={r.period.start} type="button" class="review-row" onClick={() => setOpen(r.period.start)}>
            <span class="review-row-period">{periodLabelLong(countedPeriod(r.period, data.value.settings!.startDate))}</span>
            <span class="review-row-choice">{CHOICE_LABEL[r.choice]}</span>
            <span class={`review-row-diff${diff < 0 ? ' negative' : ''}`}>{diffText(diff)}</span>
          </button>
        );
      })}
      {selected && <HistorySheet review={selected} onClose={() => setOpen(null)} />}
    </section>
  );
}

function HistorySheet({ review, onClose }: { review: Review; onClose: () => void }) {
  const { period, choice, memo } = review;
  // Re-run on the saved period with today's data (spec 7.3); never the stored result.
  const result = liveReview(period);
  const fixed = data.value.adjustments
    .filter((a) => a.sourcePeriodStart === period.start)
    .reduce((s, a) => s + a.amount, 0);
  return (
    <Sheet open title={`${periodLabel(countedPeriod(period, data.value.settings!.startDate))}の振り返り`} onClose={onClose}>
      <ReviewSummary result={result} />
      <p class="review-line">選んだ扱い：{CHOICE_LABEL[choice]}</p>
      {memo && <p class="review-line">メモ：{memo}</p>}
      {choice === 'carry' && fixed !== 0 && <p class="review-line">確定時に決めた繰越 +{formatYen(fixed)}</p>}
      {choice === 'recover' && fixed !== 0 && <p class="review-line negative">確定時に決めた取り戻し {formatYen(fixed)}</p>}
    </Sheet>
  );
}
