import type { ForecastRow } from '../../domain/forecast';
import type { Goal } from '../../domain/types';

/** Drawing area of the chart's viewBox (stretched to the screen width). */
export const CHART_W = 300;
export const CHART_H = 200;

export interface Segment {
  x1: number; y1: number; x2: number; y2: number;
  /** true when the segment ends in a plan month (drawn dashed) */
  plan: boolean;
  /** true when either end balance is below 0 */
  negative: boolean;
}

/** Index -> x in [0, width]; a single point sits at 0. */
export const scaleX = (index: number, count: number, width: number): number =>
  count <= 1 ? 0 : (index / (count - 1)) * width;

/** Value -> y in [0, height] (max at the top). */
export const scaleY = (value: number, min: number, max: number, height: number): number =>
  max === min ? height / 2 : ((max - value) / (max - min)) * height;

/** Y range over balances and the goal target; always includes 0. */
export function yRange(rows: ForecastRow[], goal: Goal | null): { min: number; max: number } {
  const values = [0, ...rows.map((r) => r.balance)];
  if (goal) values.push(goal.targetBalance);
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function buildSegments(rows: ForecastRow[], goal: Goal | null = null): Segment[] {
  const { min, max } = yRange(rows, goal);
  const pts = rows.map((r, i) => ({
    x: scaleX(i, rows.length, CHART_W), y: scaleY(r.balance, min, max, CHART_H),
  }));
  return rows.slice(1).map((r, i) => ({
    x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y,
    plan: r.kind === 'plan',
    negative: rows[i].balance < 0 || r.balance < 0,
  }));
}
