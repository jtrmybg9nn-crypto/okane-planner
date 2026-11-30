import type { ForecastRow } from './forecast';
import { ceilDiv } from './money';
import { monthsBetween, ymOf } from './month';
import type { Goal, ISODate } from './types';

export type GoalEvaluation =
  | { status: 'ahead'; surplus: number }
  | { status: 'short'; shortfall: number; perMonth: number }
  | { status: 'out-of-range' };

export function evaluateGoal(goal: Goal, rows: ForecastRow[], today: ISODate): GoalEvaluation {
  const current = ymOf(today);
  if (goal.month < current) return { status: 'out-of-range' };
  const row = rows.find(r => r.month === goal.month);
  if (!row) return { status: 'out-of-range' };
  if (row.balance >= goal.targetBalance) return { status: 'ahead', surplus: row.balance - goal.targetBalance };
  const shortfall = goal.targetBalance - row.balance;
  return { status: 'short', shortfall, perMonth: ceilDiv(shortfall, monthsBetween(current, goal.month) + 1) };
}
