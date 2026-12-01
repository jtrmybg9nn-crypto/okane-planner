import { useState } from 'preact/hooks';
import { data, today } from '../../state/store';
import { countedPeriod, pendingReviews, nextPeriod } from '../../domain/periods';
import { MonthEditor } from './MonthEditor';
import { periodLabel } from './format';
import { ReviewHistory } from './ReviewHistory';
import { ReviewScreen } from './ReviewScreen';
import type { Period } from '../../domain/types';

export function ReviewView() {
  const d = data.value;
  const [confirmed, setConfirmed] = useState<Period | null>(null);
  const [editing, setEditing] = useState(false);
  const [oldest] = d.settings ? pendingReviews(d.settings.income, d.settings.startDate, d.reviews, today.value) : [];

  return (
    <div class="review-view">
      {confirmed && (
        <div class="review-done">
          <p class="review-line">{periodLabel(countedPeriod(confirmed, d.settings!.startDate))}の振り返りを確定しました</p>
          <button type="button" class="btn wide" onClick={() => setEditing(true)}>次の期の計画を確認する</button>
          {editing && <MonthEditor month={nextPeriod(confirmed).start} onClose={() => setEditing(false)} />}
        </div>
      )}
      {oldest ? (
        <ReviewScreen key={oldest.start} period={oldest} onConfirmed={setConfirmed} />
      ) : (
        !confirmed && <p class="muted">振り返りを待っている期はありません</p>
      )}
      <ReviewHistory />
    </div>
  );
}
