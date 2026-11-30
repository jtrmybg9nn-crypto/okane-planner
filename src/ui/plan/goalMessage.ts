import { forecast, forecastMonths } from '../../domain/forecast';
import { evaluateGoal, type GoalEvaluation } from '../../domain/goal';
import type { AppData, ISODate } from '../../domain/types';
import { formatYen } from '../../domain/money';

/** Copy for a goal evaluation (spec 7.5, R19). Pure; no UI imports. */
export function goalMessage(r: GoalEvaluation): string {
  switch (r.status) {
    case 'ahead':
      return `このペースなら目標を ${formatYen(r.surplus)} 上回る見込み`;
    case 'short':
      return `${formatYen(r.shortfall)} 足りない見込み。毎月あと ${formatYen(r.perMonth)} 減らせば届きます`;
    case 'out-of-range':
      return '目標の年月が過ぎています。新しい目標を設定してください';
  }
}

/** Goal message for the saved data; null when there is no goal or no settings. */
export function goalStatusMessage(data: AppData, today: ISODate): string | null {
  const { goal, settings } = data;
  if (!goal || !settings) return null;
  const rows = forecast({
    data: data as AppData & { settings: NonNullable<AppData['settings']> },
    today,
    months: forecastMonths(settings.forecastYears, goal, today),
  });
  return goalMessage(evaluateGoal(goal, rows, today));
}
