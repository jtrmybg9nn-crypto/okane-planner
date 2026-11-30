import { useRef, useState } from 'preact/hooks';
import { data, saveSettings, today } from '../../state/store';
import { SAVE_ERROR, parseAmount } from '../month/fields';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const START_DATE_ERROR = '出発日は今日までの日付を選んでください';

export function BasicSettings() {
  const settings = data.value.settings!;
  const [balance, setBalance] = useState(String(settings.startBalance));
  const [startDate, setStartDate] = useState(settings.startDate);
  const [amount, setAmount] = useState(String(settings.income.amount));
  const [interval, setInterval] = useState(String(settings.income.intervalMonths));
  const [nextDate, setNextDate] = useState(settings.income.nextDate);
  const [target, setTarget] = useState(String(settings.monthlyTarget));
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const b = parseAmount(balance);
  const a = parseAmount(amount);
  const i = parseAmount(interval);
  const t = parseAmount(target);
  const valid = b !== null && a !== null && a >= 1 && i !== null && i >= 1 && t !== null
    && DATE_RE.test(startDate) && DATE_RE.test(nextDate);

  const edit = (set: (v: string) => void) => (e: Event) => {
    set((e.currentTarget as HTMLInputElement).value);
    setStatus(null);
    setError(null);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!valid || busy.current) return;
    setStatus(null);
    if (startDate > today.value) { setError(START_DATE_ERROR); return; }
    busy.current = true;
    setError(null);
    try {
      await saveSettings({
        ...settings, startBalance: b, startDate, monthlyTarget: t,
        income: { amount: a, intervalMonths: i, nextDate },
      });
      setStatus('保存しました');
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  return (
    <form class="set-section" onSubmit={submit} noValidate>
      <label class="field">
        <span>出発時の残高</span>
        <input type="text" inputMode="numeric" value={balance} onInput={edit(setBalance)} />
      </label>
      <label class="field">
        <span>出発日</span>
        <input type="date" max={today.value} value={startDate} onInput={edit(setStartDate)} />
      </label>
      <label class="field">
        <span>仕送りの金額</span>
        <input type="text" inputMode="numeric" value={amount} onInput={edit(setAmount)} />
      </label>
      <label class="field">
        <span>間隔（ヶ月）</span>
        <input type="text" inputMode="numeric" value={interval} onInput={edit(setInterval)} />
      </label>
      <label class="field">
        <span>次に仕送りが入る日</span>
        <input type="date" value={nextDate} onInput={edit(setNextDate)} />
      </label>
      <label class="field">
        <span>月の目安</span>
        <input type="text" inputMode="numeric" value={target} onInput={edit(setTarget)} />
      </label>
      {error && <p class="error" role="alert">{error}</p>}
      {status && <p class="set-status" role="status">{status}</p>}
      <button type="submit" class="btn primary wide" disabled={!valid}>保存</button>
    </form>
  );
}
