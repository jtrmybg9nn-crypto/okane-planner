import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { data, saveSettings, today } from '../../state/store';
import { forecast, forecastMonths } from '../../domain/forecast';
import { formatYen } from '../../domain/money';
import type { Settings } from '../../domain/types';
import { SAVE_ERROR } from '../month/fields';
import { formatYM } from '../plan/format';
import { goalStatusMessage } from '../plan/goalMessage';
import { BalanceChart } from './BalanceChart';

const YEARS = [1, 2, 3, 4, 5];

export function ForecastScreen() {
  const settings = data.value.settings as Settings;
  const { goal } = data.value;
  const years = settings.forecastYears;
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const currentRow = useRef<HTMLTableRowElement>(null);

  const rows = useMemo(
    () => forecast({
      data: data.value as typeof data.value & { settings: Settings },
      today: today.value, months: forecastMonths(years, goal, today.value),
    }),
    [data.value, today.value, years],
  );
  const goalText = goalStatusMessage(data.value, today.value);

  useEffect(() => { currentRow.current?.scrollIntoView?.({ block: 'center' }); }, []);

  const pick = async (n: number) => {
    if (n === years || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await saveSettings({ ...settings, forecastYears: n });
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  return (
    <section class="screen forecast-screen">
      <h1 class="screen-title">見通し</h1>
      <div class="seg forecast-seg">
        {YEARS.map((n) => (
          <button key={n} type="button" class={`seg-btn${n === years ? ' active' : ''}`}
            onClick={() => pick(n)}>{n}年</button>
        ))}
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {goalText && <p class="notice">長期目標：{goalText}</p>}
      <BalanceChart rows={rows} goal={goal} />
      <div class="table-scroll">
        <table class="forecast-table">
          <thead>
            <tr><th>月</th><th class="num">残高</th><th class="num">収入</th><th class="num">支出</th><th>予定出費</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month} class={r.kind} ref={r.kind === 'current' ? currentRow : undefined}>
                <th scope="row" class="row-head">
                  {formatYM(r.month)}
                  {r.periodStart && <span class="badge">新しい期</span>}
                </th>
                <td class={`num bal${r.balance < 0 ? ' negative' : ''}`}>{formatYen(r.balance)}</td>
                <td class="num">{r.income > 0 ? formatYen(r.income) : '—'}</td>
                <td class="num">{formatYen(r.spending)}</td>
                <td class="pay">
                  {r.plannedPayments.map((p, i) => <div key={i}>{p.name} {formatYen(p.amount)}</div>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
