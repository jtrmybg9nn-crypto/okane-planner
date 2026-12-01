import { useRef, useState } from 'preact/hooks';
import { data, saveReview, today } from '../../state/store';
import { countedPeriod } from '../../domain/periods';
import { adjustmentsFromChoice } from '../../domain/review';
import { SAVE_ERROR } from '../month/fields';
import { periodLabel } from './format';
import { goalStatusMessage } from './goalMessage';
import { liveReview } from './reviewResult';
import { ReviewSummary } from './ReviewSummary';
import type { Period, ReviewChoice } from '../../domain/types';

const OPTIONS = {
  surplus: [['save', '貯金に回す'], ['carry', '次の期に繰り越す']],
  deficit: [['accept', 'そのまま受け入れる'], ['recover', '次の期で取り戻す']],
} as const;

export function ReviewScreen({ period, onConfirmed }: { period: Period; onConfirmed: (p: Period) => void }) {
  const result = liveReview(period);
  const diff = result.diff;
  const [picked, setPicked] = useState<ReviewChoice | null>(null);
  const [memo, setMemo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const options = diff > 0 ? OPTIONS.surplus : diff < 0 ? OPTIONS.deficit : null;
  const choice: ReviewChoice = diff === 0 ? 'save' : picked ?? options![0][0];
  const goal = goalStatusMessage(data.value, today.value);

  const confirm = async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    const note = memo.trim();
    try {
      await saveReview(
        { period, createdAt: new Date().toISOString(), result, choice, ...(note ? { memo: note } : {}) },
        adjustmentsFromChoice(period, diff, choice),
      );
      onConfirmed(period);
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  return (
    <section class="review-screen">
      <h2 class="section-title">{periodLabel(countedPeriod(period, data.value.settings!.startDate))}の振り返り</h2>
      <ReviewSummary result={result} />
      {options && (
        <fieldset class="review-choice">
          <legend class="review-sub">{diff > 0 ? '余りの扱い' : '超過の扱い'}</legend>
          {options.map(([value, label]) => (
            <label key={value} class="radio">
              <input type="radio" name="review-choice" value={value} checked={choice === value} onChange={() => setPicked(value)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <label class="field">
        <span>メモ</span>
        <input type="text" value={memo} onInput={(e) => setMemo(e.currentTarget.value)} />
      </label>
      {goal && <p class="review-line">長期目標：{goal}</p>}
      {error && <p class="error" role="alert">{error}</p>}
      <button type="button" class="btn primary wide" onClick={confirm}>確定</button>
    </section>
  );
}
