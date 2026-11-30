import { data } from '../../state/store';
import { formatYen } from '../../domain/money';
import type { ReviewResult } from '../../domain/types';

/** Read-only numbers of a review, shared by the pending review and the history sheet. */
export function ReviewSummary({ result }: { result: ReviewResult }) {
  const names = new Map(data.value.categories.map((c) => [c.id, c]));
  const rows = result.byCategory.filter((r) => {
    const cat = names.get(r.categoryId);
    return cat && cat.system !== 'unknown' && (r.plan !== undefined || r.actual !== 0);
  });
  const diff = result.diff;
  return (
    <div class="review-summary">
      <p class="review-line">計画 {formatYen(result.planTotal)} / 実績 {formatYen(result.actualTotal)}</p>
      {diff > 0 && <p class="review-diff">余り {formatYen(diff)}</p>}
      {diff < 0 && <p class="review-diff negative">超過 {formatYen(-diff)}</p>}
      {diff === 0 && <p class="review-diff">計画どおり</p>}
      <p class="review-line muted">期間中の収入 {formatYen(result.income)}</p>
      <p class="review-line muted">期間中の支出 {formatYen(result.expense)}</p>
      <p class="review-line muted">期首の残高 {formatYen(result.openingBalance)}</p>
      <p class="review-line muted">期末の残高 {formatYen(result.closingBalance)}</p>
      <ul class="review-cats">
        {rows.map((r) => (
          <li key={r.categoryId} class="review-cat">
            <span class="review-cat-name">{names.get(r.categoryId)!.name}</span>
            <span class="review-cat-value">
              {r.plan === undefined
                ? `— / ${formatYen(r.actual)}`
                : `${formatYen(r.plan)} / ${formatYen(r.actual)}${r.rate === undefined ? '' : ` ${Math.round(r.rate * 100)}%`}`}
            </span>
          </li>
        ))}
      </ul>
      <p class="review-line">使途不明 {formatYen(result.unknownTotal)}</p>
      {result.planned.length > 0 && (
        <div class="review-planned">
          <h3 class="review-sub">予定出費</h3>
          <ul class="review-cats">
            {result.planned.map((p) => (
              <li key={p.plannedExpenseId} class="review-cat">
                <span class="review-cat-name">{p.name}（{Number(p.dueMonth.split('-')[1])}月）</span>
                <span class="review-cat-value">予定 {formatYen(p.planned)} / 支払い {formatYen(p.paid)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
