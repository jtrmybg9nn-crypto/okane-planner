import type { ForecastRow } from '../../domain/forecast';
import type { Goal } from '../../domain/types';
import { CHART_H, CHART_W, buildSegments, scaleX, scaleY, yRange } from './chartGeometry';

/** Balance line chart in plain SVG; stretches to the full width, no chart library. */
export function BalanceChart({ rows, goal }: { rows: ForecastRow[]; goal: Goal | null }) {
  const { min, max } = yRange(rows, goal);
  const y = (v: number) => scaleY(v, min, max, CHART_H);
  const goalIndex = goal ? rows.findIndex((r) => r.month === goal.month) : -1;
  return (
    <svg
      class="balance-chart" role="img" aria-label="残高の見通しのグラフ"
      viewBox={`-8 -8 ${CHART_W + 16} ${CHART_H + 16}`} preserveAspectRatio="none"
    >
      {rows.map((r, i) => r.periodStart && (
        <line key={`p${r.month}`} class="period-line" vector-effect="non-scaling-stroke"
          x1={scaleX(i, rows.length, CHART_W)} x2={scaleX(i, rows.length, CHART_W)} y1={0} y2={CHART_H} />
      ))}
      <line class="zero-line" vector-effect="non-scaling-stroke" x1={0} x2={CHART_W} y1={y(0)} y2={y(0)} />
      {buildSegments(rows, goal).map((s, i) => (
        <line key={i} vector-effect="non-scaling-stroke"
          class={`${s.plan ? 'line-plan' : 'line-actual'}${s.negative ? ' negative' : ''}`}
          x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
      ))}
      {goal && goalIndex >= 0 && (
        <line class="goal-dot" vector-effect="non-scaling-stroke"
          x1={scaleX(goalIndex, rows.length, CHART_W)} x2={scaleX(goalIndex, rows.length, CHART_W)}
          y1={y(goal.targetBalance)} y2={y(goal.targetBalance)} />
      )}
    </svg>
  );
}
