import { useRef, useState } from 'preact/hooks';
import { ctx, data, saveMonthPlan, setMonthPlans } from '../../state/store';
import { formatYen } from '../../domain/money';
import { adjustmentFor, allocationsFor, copyMonthForward } from '../../domain/plan';
import { freeAmount } from '../../domain/sinkingFund';
import { Sheet } from '../Sheet';
import { SAVE_ERROR, parseAmount } from '../month/fields';
import { adjustmentLine } from './format';
import type { MonthPlan, YM } from '../../domain/types';

export function MonthEditor({ month, onClose }: { month: YM; onClose: () => void }) {
  const c = ctx.value!;
  const cats = [...data.value.categories].sort((a, b) => a.order - b.order);
  const existing = c.monthPlans.find((p) => p.month === month);
  const free = freeAmount(c.settings, c.plannedExpenses, month);
  const adj = adjustmentFor(c, month);
  const [total, setTotal] = useState(existing?.total === undefined ? '' : String(existing.total));
  const [alloc, setAlloc] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(allocationsFor(c, month)).map(([k, v]) => [k, String(v)])));
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const totalVal = total.trim() === '' ? undefined : parseAmount(total);
  const allocVals = cats.map((k) => {
    const t = (alloc[k.id] ?? '').trim();
    return { id: k.id, v: t === '' ? undefined : parseAmount(t) };
  });
  const valid = totalVal !== null && allocVals.every((a) => a.v !== null);
  const sum = allocVals.reduce((s, a) => s + (a.v ?? 0), 0);
  const left = (totalVal ?? free) + adj - sum;

  const build = (): MonthPlan => ({
    month,
    ...(totalVal !== undefined && totalVal !== null ? { total: totalVal } : {}),
    allocations: Object.fromEntries(allocVals.filter((a) => a.v != null).map((a) => [a.id, a.v as number])),
  });

  const run = async (op: (p: MonthPlan) => Promise<void>) => {
    if (!valid || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await op(build());
      onClose();
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };
  const save = () => run((p) => saveMonthPlan(p));
  const copy = () => run((p) => {
    const plans = [...c.monthPlans.filter((x) => x.month !== month), p];
    return setMonthPlans(copyMonthForward(plans, month));
  });

  const [y, m] = month.split('-');
  return (
    <Sheet open title={`${y}年${Number(m)}月の計画`} onClose={onClose}>
      <label class="field">
        <span>月の計画合計</span>
        <input type="text" inputMode="numeric" value={total} placeholder={String(free)} onInput={(e) => setTotal(e.currentTarget.value)} />
      </label>
      <p class="muted editor-line">自由に使える額 {formatYen(free)}</p>
      {adj !== 0 && <p class={`editor-line${adj < 0 ? ' negative' : ''}`}>{adjustmentLine(adj)}</p>}
      {cats.map((k) => (
        <label class="field" key={k.id}>
          <span>{k.name}</span>
          <input
            type="text" inputMode="numeric" value={alloc[k.id] ?? ''}
            onInput={(e) => setAlloc({ ...alloc, [k.id]: e.currentTarget.value })}
          />
        </label>
      ))}
      <p class={`editor-line editor-unallocated${left < 0 ? ' negative' : ''}`} data-testid="editor-unallocated">未配分 {formatYen(left)}</p>
      {error && <p class="error" role="alert">{error}</p>}
      <button type="button" class="btn primary wide" disabled={!valid} onClick={save}>保存</button>
      <button type="button" class="btn wide" disabled={!valid} onClick={copy}>この配分を3月までコピー</button>
    </Sheet>
  );
}
