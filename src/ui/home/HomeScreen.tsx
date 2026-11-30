import { useEffect, useRef, useState } from 'preact/hooks';
import { addTxn, ctx, data, deleteTxn, today } from '../../state/store';
import { formatYen } from '../../domain/money';
import { planTotal, remainingThisMonth } from '../../domain/plan';
import { ymOf } from '../../domain/month';
import { applyKey, Keypad, type KeyName } from './Keypad';

interface ToastState { id: string; text: string }

export function HomeScreen() {
  const c = ctx.value;
  const settings = data.value.settings;
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<'cash' | 'paypay'>('cash');
  const [detail, setDetail] = useState(false);
  const [memo, setMemo] = useState('');
  const [date, setDate] = useState('');
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!c || !settings) return null;
  const month = ymOf(today.value);
  const remaining = remainingThisMonth(c, data.value.txns, month);
  const categories = data.value.categories
    .filter((x) => x.system !== 'unknown')
    .sort((a, b) => a.order - b.order);

  const record = async (categoryId: string, name: string) => {
    if (amount === 0) return;
    const paid = amount;
    const memoText = memo.trim();
    setAmount(0);
    setMemo('');
    setDate('');
    const txn = await addTxn({
      date: date || today.value, kind: 'expense', amount: paid, categoryId, method,
      ...(memoText ? { memo: memoText } : {}), source: 'manual',
    });
    clearTimeout(timer.current);
    setToast({ id: txn.id, text: `${name} ${formatYen(paid)} を記録しました` });
    timer.current = setTimeout(() => setToast(null), 4000);
  };

  const undo = async () => {
    if (!toast) return;
    const id = toast.id;
    clearTimeout(timer.current);
    setToast(null);
    await deleteTxn(id);
  };

  return (
    <section class="screen home">
      <div class="summary">
        <div class="summary-label">今月あと使える額</div>
        <div class={remaining < 0 ? 'summary-value negative' : 'summary-value'} data-testid="remaining">
          {formatYen(remaining)}
        </div>
        <div class="summary-plan">（今月の計画 {formatYen(planTotal(c, month))}）</div>
      </div>

      <div class="amount" data-testid="amount">{formatYen(amount)}</div>

      <div class="row">
        <div class="seg" role="group" aria-label="支払い方法">
          {(['cash', 'paypay'] as const).map((m) => (
            <button
              key={m}
              type="button"
              class={method === m ? 'seg-btn active' : 'seg-btn'}
              aria-pressed={method === m}
              onClick={() => setMethod(m)}
            >
              {m === 'cash' ? '現金' : 'PayPay'}
            </button>
          ))}
        </div>
        <button type="button" class="btn ghost" aria-expanded={detail} onClick={() => setDetail(!detail)}>詳細</button>
      </div>

      {detail && (
        <div class="detail">
          <label class="field">
            <span>メモ</span>
            <input type="text" value={memo} onInput={(e) => setMemo(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>日付</span>
            <input
              type="date"
              min={settings.startDate}
              max={today.value}
              value={date}
              onInput={(e) => setDate(e.currentTarget.value)}
            />
          </label>
        </div>
      )}

      <Keypad onKey={(k: KeyName) => setAmount((a) => applyKey(a, k))} />

      <div class="cats">
        {categories.map((cat) => (
          <button key={cat.id} type="button" class="btn cat" onClick={() => record(cat.id, cat.name)}>
            {cat.name}
          </button>
        ))}
      </div>

      {toast && (
        <div class="toast" role="status">
          <span>{toast.text}</span>
          <button type="button" class="toast-undo" onClick={undo}>取り消す</button>
        </div>
      )}
    </section>
  );
}
