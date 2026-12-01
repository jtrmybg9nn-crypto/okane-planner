import { useRef, useState } from 'preact/hooks';
import { data, doReconcile, today } from '../../state/store';
import { allowanceWindowOpen, currentBalance } from '../../domain/balance';
import { formatYen } from '../../domain/money';
import { Sheet } from '../Sheet';
import { parseAmount } from './fields';

const FIELDS = [
  { key: 'cash', label: '財布の現金' },
  { key: 'bank', label: '口座' },
  { key: 'paypay', label: 'PayPay' },
] as const;

export function ReconcileSheet({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const settings = data.value.settings!;
  const [text, setText] = useState({ cash: '', bank: '', paypay: '' });
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const num = (s: string) => (s.trim() === '' ? 0 : parseAmount(s));
  const cash = num(text.cash), bank = num(text.bank), paypay = num(text.paypay);
  const valid = cash !== null && bank !== null && paypay !== null;
  const touched = [text.cash, text.bank, text.paypay].some((s) => s.trim() !== '');
  const total = valid ? cash + bank + paypay : 0;

  const submit = async () => {
    if (!valid || !touched || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const message = await doReconcile({ cash, bank, paypay });
      onDone(message);
    } catch {
      setError('残高を合わせられませんでした');
    } finally {
      busy.current = false;
    }
  };

  return (
    <Sheet open title="残高を合わせる" onClose={onClose}>
      <p class="muted">
        アプリ上の残高 <span data-testid="app-balance">{formatYen(currentBalance(settings, data.value.txns))}</span>
      </p>
      {FIELDS.map((f) => (
        <label class="field" key={f.key}>
          <span>{f.label}</span>
          <input
            type="text" inputMode="numeric" value={text[f.key]}
            onInput={(e) => setText({ ...text, [f.key]: e.currentTarget.value })}
          />
        </label>
      ))}
      <p>
        合計 <strong data-testid="reconcile-total">{formatYen(total)}</strong>
      </p>
      {allowanceWindowOpen(settings.income, today.value) && (
        <p class="muted">仕送りの受け取りがまだ記録されていません。受け取っていれば、先に記録してください</p>
      )}
      {error && <p class="error" role="alert">{error}</p>}
      <button type="button" class="btn primary wide" disabled={!valid || !touched} onClick={submit}>確定</button>
    </Sheet>
  );
}
