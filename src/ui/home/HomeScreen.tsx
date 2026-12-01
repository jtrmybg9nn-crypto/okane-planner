import { useEffect, useRef, useState } from 'preact/hooks';
import { addTxn, ctx, data, deleteTxn, receiveAllowance, today } from '../../state/store';
import { formatYen } from '../../domain/money';
import { planTotal, remainingThisMonth } from '../../domain/plan';
import { ymOf } from '../../domain/month';
import { countedPeriod } from '../../domain/periods';
import { Banner } from '../Banner';
import { goTo } from '../nav';
import { periodLabel } from '../plan/format';
import { dismiss, dismissed, homeBanners, type HomeBanner } from './banners';
import { applyKey, Keypad, type KeyName } from './Keypad';

const bannerKey = (b: HomeBanner): string =>
  b.kind === 'review' ? `review:${b.period.start}`
    : b.kind === 'allowance' ? `allowance:${data.value.settings?.income.nextDate}` : 'backup';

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
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!c || !settings) return null;
  const month = ymOf(today.value);
  const remaining = remainingThisMonth(c, data.value.txns, month);
  const categories = data.value.categories
    .filter((x) => x.system !== 'unknown')
    .sort((a, b) => a.order - b.order);

  const record = async (categoryId: string, name: string) => {
    if (amount === 0 || busy.current) return;
    if (date && (date < settings.startDate || date > today.value)) {
      setError('日付は出発日から今日までの範囲で選んでください');
      return;
    }
    const paid = amount;
    const memoText = memo.trim();
    const prev = { memo, date };
    busy.current = true;
    setError(null);
    setAmount(0);
    setMemo('');
    setDate('');
    try {
      const txn = await addTxn({
        date: date || today.value, kind: 'expense', amount: paid, categoryId, method,
        ...(memoText ? { memo: memoText } : {}), source: 'manual',
      });
      clearTimeout(timer.current);
      setToast({ id: txn.id, text: `${name} ${formatYen(paid)} を記録しました` });
      timer.current = setTimeout(() => setToast(null), 4000);
    } catch {
      setAmount(paid);
      setMemo(prev.memo);
      setDate(prev.date);
      setError('記録できませんでした。もう一度お試しください');
    } finally {
      busy.current = false;
    }
  };

  const undo = async () => {
    if (!toast || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await deleteTxn(toast.id);
      clearTimeout(timer.current);
      setToast(null);
    } catch {
      setError('取り消せませんでした');
    } finally {
      busy.current = false;
    }
  };

  const receive = async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await receiveAllowance();
    } catch {
      setError('受け取りを記録できませんでした');
    } finally {
      busy.current = false;
    }
  };

  const banners = homeBanners(data.value, today.value).filter((b) => !dismissed.value.has(bannerKey(b)));

  return (
    <section class="screen home">
      {banners.map((b) => {
        const close = () => dismiss(bannerKey(b));
        if (b.kind === 'review') {
          return (
            <Banner key={bannerKey(b)} tone="info" onClose={close} action={{ label: '振り返る', onClick: () => goTo('計画', '振り返り') }}>
              {periodLabel(countedPeriod(b.period, data.value.settings!.startDate))}の振り返りができます（先に残高を合わせておくと正確になります）
            </Banner>
          );
        }
        if (b.kind === 'allowance') {
          return (
            <Banner key={bannerKey(b)} tone="info" onClose={close} action={{ label: '受け取った', onClick: receive }}>
              仕送り {formatYen(b.amount)} を受け取りましたか？
            </Banner>
          );
        }
        return (
          <Banner key={bannerKey(b)} tone="info" onClose={close} action={{ label: 'バックアップ', onClick: () => goTo('設定') }}>
            前回のバックアップから30日以上たっています
          </Banner>
        );
      })}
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

      {error && <p class="error" role="alert">{error}</p>}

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
