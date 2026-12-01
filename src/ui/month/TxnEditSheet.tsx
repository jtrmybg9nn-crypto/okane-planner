import { useRef, useState } from 'preact/hooks';
import { data, deleteTxn, today, updateTxn } from '../../state/store';
import { isLatestAllowance } from '../../domain/balance';
import { formatYen } from '../../domain/money';
import type { Txn } from '../../domain/types';
import { Sheet } from '../Sheet';
import { DATE_ERROR, SAVE_ERROR, dateInRange, parseAmount } from './fields';

export function TxnEditSheet({ txn, label, onClose }: { txn: Txn; label: string; onClose: () => void }) {
  const settings = data.value.settings!;
  const isDaily = txn.kind === 'expense' && !txn.plannedExpenseId && txn.source === 'manual';
  const readOnly = txn.source === 'reconcile';
  const [amount, setAmount] = useState(String(txn.amount));
  const [categoryId, setCategoryId] = useState(txn.categoryId ?? '');
  const [method, setMethod] = useState(txn.method);
  const [date, setDate] = useState(txn.date);
  const [memo, setMemo] = useState(txn.memo ?? '');
  const [confirming, setConfirming] = useState(false);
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
      const { memo: _old, ...rest } = txn;
      const m = memo.trim();
      await updateTxn({
        ...rest, amount: parsed, date,
        ...(isDaily ? { categoryId, method } : {}),
        ...(m ? { memo: m } : {}),
      });
      onClose();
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
      await deleteTxn(txn.id);
      onClose();
    } catch {
      setError('削除できませんでした');
    } finally {
      busy.current = false;
    }
  };

  const categories = data.value.categories
    .filter((c) => c.system !== 'unknown')
    .sort((a, b) => a.order - b.order);

  return (
    <Sheet open title="記録を直す" onClose={onClose}>
      {readOnly ? (
        <p>
          {txn.date} {label} {formatYen(txn.amount)}
          <br /><span class="muted">残高合わせで記録されたものです</span>
        </p>
      ) : (
        <>
          <label class="field">
            <span>金額</span>
            <input type="text" inputMode="numeric" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
          </label>
          {isDaily && (
            <>
              <label class="field">
                <span>カテゴリ</span>
                <select value={categoryId} onInput={(e) => setCategoryId(e.currentTarget.value)}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <div class="seg" role="group" aria-label="支払い方法">
                {(['cash', 'paypay'] as const).map((m) => (
                  <button
                    key={m} type="button" class={method === m ? 'seg-btn active' : 'seg-btn'}
                    aria-pressed={method === m} onClick={() => setMethod(m)}
                  >
                    {m === 'cash' ? '現金' : 'PayPay'}
                  </button>
                ))}
              </div>
            </>
          )}
          <label class="field">
            <span>日付</span>
            <input type="date" min={settings.startDate} max={today.value} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>メモ</span>
            <input type="text" value={memo} onInput={(e) => setMemo(e.currentTarget.value)} />
          </label>
        </>
      )}
      {error && <p class="error" role="alert">{error}</p>}
      {confirming && isLatestAllowance(data.value.txns, txn) && (
        <p class="muted">次の仕送り日も1回分戻ります</p>
      )}
      {confirming ? (
        <div class="row">
          <button type="button" class="btn danger" onClick={remove}>削除する</button>
          <button type="button" class="btn" onClick={() => setConfirming(false)}>やめる</button>
        </div>
      ) : (
        <div class="row">
          {!readOnly && <button type="button" class="btn primary" disabled={!valid} onClick={save}>保存</button>}
          <button type="button" class="btn" onClick={() => setConfirming(true)}>削除</button>
        </div>
      )}
    </Sheet>
  );
}
