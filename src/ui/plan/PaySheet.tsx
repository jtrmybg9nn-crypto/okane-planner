import { useRef, useState } from 'preact/hooks';
import { addTxn, data, today } from '../../state/store';
import { formatYen } from '../../domain/money';
import { addMonths, ymOf } from '../../domain/month';
import { suggestOccurrence } from '../../domain/payments';
import { dueMonths } from '../../domain/sinkingFund';
import type { PlannedExpense, YM } from '../../domain/types';
import { formatYM } from './format';
import { Sheet } from '../Sheet';
import { DATE_ERROR, SAVE_ERROR, dateInRange, parseAmount } from '../month/fields';

export function PaySheet({ pe, onClose, onPaid }: { pe: PlannedExpense; onClose: () => void; onPaid: (msg: string) => void }) {
  const settings = data.value.settings!;
  const [amount, setAmount] = useState(String(pe.amount));
  const [date, setDate] = useState(today.value);
  const [method, setMethod] = useState<'cash' | 'paypay'>('cash');
  const [memo, setMemo] = useState('');
  const [picked, setPicked] = useState<YM | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const parsed = parseAmount(amount);
  const valid = parsed !== null && parsed >= 1;
  const recurring = pe.schedule.type === 'recurring';
  const months = recurring ? dueMonths(pe, ymOf(settings.startDate), addMonths(ymOf(today.value), 12)) : [];
  const suggested = recurring ? suggestOccurrence(pe, data.value.txns, settings.startDate, date) : undefined;
  const forMonth: YM | undefined = recurring
    ? picked ?? suggested
    : (pe.schedule.type === 'once' && dueMonths(pe, ymOf(settings.startDate), ymOf(pe.schedule.dueDate)).length > 0
      ? ymOf(pe.schedule.dueDate) : undefined);

  const save = async () => {
    if (!valid || busy.current) return;
    if (!dateInRange(date, settings.startDate, today.value)) { setError(DATE_ERROR); return; }
    busy.current = true;
    setError(null);
    try {
      const m = memo.trim();
      await addTxn({
        date, kind: 'expense', amount: parsed, plannedExpenseId: pe.id, method,
        ...(forMonth ? { forMonth } : {}), ...(m ? { memo: m } : {}), source: 'manual',
      });
      onPaid(`${pe.name} ${formatYen(parsed)} を記録しました`);
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  return (
    <Sheet open title="支払いを記録" onClose={onClose}>
      <p>予定出費：{pe.name}</p>
      <label class="field">
        <span>金額</span>
        <input type="text" inputMode="numeric" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>日付</span>
        <input type="date" min={settings.startDate} max={today.value} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
      </label>
      {recurring && (
        <label class="field">
          <span>どの回の分ですか</span>
          <select value={forMonth ?? ''} onInput={(e) => setPicked(e.currentTarget.value)}>
            {months.map((m) => <option key={m} value={m}>{formatYM(m)}分</option>)}
          </select>
        </label>
      )}
      <div class="seg" role="group" aria-label="支払い方法">
        {(['cash', 'paypay'] as const).map((k) => (
          <button key={k} type="button" class={method === k ? 'seg-btn active' : 'seg-btn'} aria-pressed={method === k} onClick={() => setMethod(k)}>
            {k === 'cash' ? '現金' : 'PayPay'}
          </button>
        ))}
      </div>
      <label class="field">
        <span>メモ</span>
        <input type="text" value={memo} onInput={(e) => setMemo(e.currentTarget.value)} />
      </label>
      {error && <p class="error" role="alert">{error}</p>}
      <div class="row">
        <button type="button" class="btn primary" disabled={!valid} onClick={save}>記録する</button>
      </div>
    </Sheet>
  );
}
