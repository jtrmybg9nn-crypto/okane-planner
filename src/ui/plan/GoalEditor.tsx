import { useMemo, useRef, useState } from 'preact/hooks';
import { data, saveGoal, today } from '../../state/store';
import { forecast, forecastMonths } from '../../domain/forecast';
import { evaluateGoal } from '../../domain/goal';
import { formatYen } from '../../domain/money';
import { ymOf } from '../../domain/month';
import { SAVE_ERROR, parseAmount } from '../month/fields';
import { formatYM } from './format';
import { goalMessage } from './goalMessage';

export function GoalEditor() {
  const d = data.value;
  const settings = d.settings!;
  const goal = d.goal;
  const current = ymOf(today.value);
  const [month, setMonth] = useState(goal?.month ?? '');
  const [target, setTarget] = useState(goal ? String(goal.targetBalance) : '');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const parsed = parseAmount(target);
  const valid = /^\d{4}-\d{2}$/.test(month) && parsed !== null;

  const message = useMemo(() => {
    if (!goal || !d.settings) return null;
    const rows = forecast({
      data: d as typeof d & { settings: NonNullable<typeof d.settings> },
      today: today.value,
      months: forecastMonths(settings.forecastYears, goal, today.value),
    });
    return goalMessage(evaluateGoal(goal, rows, today.value));
  }, [d, goal, today.value]);

  const save = async () => {
    if (!valid || busy.current) return;
    if (month < current) { setError('目標の年月は今月以降を選んでください'); return; }
    busy.current = true;
    setError(null);
    try {
      await saveGoal({ month, targetBalance: parsed });
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  const remove = async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await saveGoal(null);
      setConfirming(false);
      setMonth('');
      setTarget('');
    } catch {
      setError('削除できませんでした');
    } finally {
      busy.current = false;
    }
  };

  return (
    <section>
      {goal ? (
        <div class="goal-summary">
          <p class="goal-line">目標：{formatYM(goal.month)}に {formatYen(goal.targetBalance)}</p>
          <p class="goal-message">{message}</p>
        </div>
      ) : (
        <p class="muted">卒業時などの目標残高を1つ決めておくと、達成できそうかが分かります</p>
      )}
      <label class="field">
        <span>目標の年月</span>
        <input type="month" min={current} value={month} onInput={(e) => setMonth(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>目標残高</span>
        <input type="text" inputMode="numeric" value={target} onInput={(e) => setTarget(e.currentTarget.value)} />
      </label>
      {error && <p class="error" role="alert">{error}</p>}
      <button type="button" class="btn primary wide" disabled={!valid} onClick={save}>保存</button>
      {goal && (confirming ? (
        <div class="row">
          <button type="button" class="btn danger" onClick={remove}>削除する</button>
          <button type="button" class="btn" onClick={() => setConfirming(false)}>やめる</button>
        </div>
      ) : (
        <button type="button" class="btn wide" onClick={() => setConfirming(true)}>目標を削除</button>
      ))}
    </section>
  );
}
