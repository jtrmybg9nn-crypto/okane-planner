import { useRef, useState } from 'preact/hooks';
import { deletePlannedExpense, savePlannedExpense, today } from '../../state/store';
import { ymOf } from '../../domain/month';
import type { PlannedExpense } from '../../domain/types';
import { Sheet } from '../Sheet';
import { SAVE_ERROR, parseAmount } from '../month/fields';

const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export function PlannedExpenseSheet({ pe, onClose }: { pe: PlannedExpense | null; onClose: () => void }) {
  const s = pe?.schedule;
  const [name, setName] = useState(pe?.name ?? '');
  const [amount, setAmount] = useState(pe ? String(pe.amount) : '');
  const [type, setType] = useState<'recurring' | 'once'>(s?.type ?? 'recurring');
  const [interval, setInterval] = useState(s?.type === 'recurring' ? String(s.intervalMonths) : '');
  const [first, setFirst] = useState(s?.type === 'recurring' ? s.firstDueDate : '');
  const [due, setDue] = useState(s?.type === 'once' ? s.dueDate : '');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const amt = parseAmount(amount);
  const iv = parseAmount(interval);
  const valid =
    name.trim() !== '' && amt !== null && amt >= 1 &&
    (type === 'recurring' ? iv !== null && iv >= 1 && isDate(first) : isDate(due));
  const monthStart = `${ymOf(today.value)}-01`;

  const save = async () => {
    if (!valid || busy.current) return;
    if (type === 'once' && due < monthStart) { setError('支払い日は今月以降の日付を選んでください'); return; }
    busy.current = true;
    setError(null);
    try {
      await savePlannedExpense({
        ...(pe ? { id: pe.id } : {}),
        name: name.trim(),
        amount: amt!,
        schedule: type === 'recurring'
          ? { type: 'recurring', intervalMonths: iv!, firstDueDate: first }
          : { type: 'once', dueDate: due },
      });
      onClose();
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  const remove = async () => {
    if (!pe || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await deletePlannedExpense(pe.id);
      onClose();
    } catch {
      setError('削除できませんでした');
    } finally {
      busy.current = false;
    }
  };

  return (
    <Sheet open title={pe ? '予定出費を編集' : '予定出費を追加'} onClose={onClose}>
      <label class="field">
        <span>名前</span>
        <input type="text" value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>金額</span>
        <input type="text" inputMode="numeric" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
      </label>
      <div class="seg" role="group" aria-label="種類">
        {([['recurring', '繰り返し'], ['once', '一度きり']] as const).map(([k, label]) => (
          <button key={k} type="button" class={type === k ? 'seg-btn active' : 'seg-btn'} aria-pressed={type === k} onClick={() => setType(k)}>
            {label}
          </button>
        ))}
      </div>
      {type === 'recurring' ? (
        <>
          <label class="field">
            <span>間隔（ヶ月）</span>
            <input type="text" inputMode="numeric" value={interval} onInput={(e) => setInterval(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>最初の支払い日</span>
            <input type="date" value={first} onInput={(e) => setFirst(e.currentTarget.value)} />
          </label>
        </>
      ) : (
        <label class="field">
          <span>支払い日</span>
          <input type="date" min={monthStart} value={due} onInput={(e) => setDue(e.currentTarget.value)} />
        </label>
      )}
      {error && <p class="error" role="alert">{error}</p>}
      {confirming ? (
        <>
          <p class="muted editor-line">これまでの支払いの記録は残ります</p>
          <div class="row">
            <button type="button" class="btn danger" onClick={remove}>削除する</button>
            <button type="button" class="btn" onClick={() => setConfirming(false)}>やめる</button>
          </div>
        </>
      ) : (
        <div class="row">
          <button type="button" class="btn primary" disabled={!valid} onClick={save}>保存</button>
          {pe && <button type="button" class="btn" onClick={() => setConfirming(true)}>削除</button>}
        </div>
      )}
    </Sheet>
  );
}
