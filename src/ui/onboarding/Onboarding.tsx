import { useState } from 'preact/hooks';
import { completeOnboarding, today } from '../../state/store';
import { addDays } from '../../domain/month';
import { formatYen } from '../../domain/money';

const isInt = (s: string, min: number): boolean => /^\d+$/.test(s) && Number(s) >= min;

export function Onboarding() {
  const [balance, setBalance] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [amount, setAmount] = useState('80000');
  const [interval, setInterval] = useState('2');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(nextDate);
  const tooEarly = dateOk && nextDate <= today.value;
  const valid = isInt(balance, 0) && dateOk && !tooEarly && isInt(amount, 1) && isInt(interval, 1);
  const target = isInt(amount, 1) && isInt(interval, 1) ? Math.floor(Number(amount) / Number(interval)) : null;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await completeOnboarding({
        startBalance: Number(balance), nextDate, amount: Number(amount), intervalMonths: Number(interval),
      });
    } catch {
      setError('保存できませんでした。もう一度お試しください');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="screen onboarding" onSubmit={submit}>
      <h1 class="screen-title">お金の計画</h1>
      <label class="field">
        <span>いまの手元のお金の合計</span>
        <input type="text" inputMode="numeric" value={balance} onInput={(e) => setBalance(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>次に仕送りが入る日</span>
        <input type="date" min={addDays(today.value, 1)} value={nextDate} onInput={(e) => setNextDate(e.currentTarget.value)} />
      </label>
      {tooEarly && <p class="error">次の仕送りの日は明日以降の日付を選んでください</p>}
      <label class="field">
        <span>仕送りの金額</span>
        <input type="text" inputMode="numeric" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>間隔（ヶ月）</span>
        <input type="text" inputMode="numeric" value={interval} onInput={(e) => setInterval(e.currentTarget.value)} />
      </label>
      <p class="target">月の目安 <strong>{target === null ? '—' : formatYen(target)}</strong></p>
      {error && <p class="error" role="alert">{error}</p>}
      <button type="submit" class="btn primary" disabled={!valid || busy}>はじめる</button>
    </form>
  );
}
