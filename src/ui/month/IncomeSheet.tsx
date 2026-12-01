import { useRef, useState } from 'preact/hooks';
import { addTxn, data, receiveAllowance, today } from '../../state/store';
import { allowanceWindowOpen } from '../../domain/balance';
import { Sheet } from '../Sheet';
import { DATE_ERROR, SAVE_ERROR, dateInRange, parseAmount } from './fields';

export function IncomeSheet({ onClose }: { onClose: () => void }) {
  const settings = data.value.settings!;
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today.value);
  const [memo, setMemo] = useState('');
  const windowOpen = allowanceWindowOpen(settings.income, today.value);
  const [asAllowance, setAsAllowance] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const parsed = parseAmount(amount);
  const valid = parsed !== null && parsed >= 1;

  const save = async () => {
    if (!valid || busy.current) return;
    if (!dateInRange(date, settings.startDate, today.value)) { setError(DATE_ERROR); return; }
    busy.current = true;
    setError(null);
    try {
      const m = memo.trim();
      if (windowOpen && asAllowance) {
        await receiveAllowance({ date, amount: parsed, ...(m ? { memo: m } : {}) });
      } else {
        await addTxn({
          kind: 'income', amount: parsed, date, method: 'cash', source: 'manual', ...(m ? { memo: m } : {}),
        });
      }
      onClose();
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  return (
    <Sheet open title="収入を記録" onClose={onClose}>
      <label class="field">
        <span>金額</span>
        <input type="text" inputMode="numeric" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>日付</span>
        <input type="date" min={settings.startDate} max={today.value} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>メモ</span>
        <input type="text" value={memo} onInput={(e) => setMemo(e.currentTarget.value)} />
      </label>
      {windowOpen && (
        <label class="radio">
          <input type="checkbox" checked={asAllowance} onChange={(e) => setAsAllowance(e.currentTarget.checked)} />
          <span>仕送りとして記録する（次の仕送り日が進みます）</span>
        </label>
      )}
      {error && <p class="error" role="alert">{error}</p>}
      <button type="button" class="btn primary wide" disabled={!valid} onClick={save}>記録する</button>
    </Sheet>
  );
}
