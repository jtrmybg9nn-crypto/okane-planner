import { useState } from 'preact/hooks';
import { ctx, data, setMonthPlans, today } from '../../state/store';
import { fiscalMonths, fiscalYearOf, ymOf } from '../../domain/month';
import { formatYen } from '../../domain/money';
import { adjustmentFor, allocationsFor, copyFiscalYear, overFree, planTotal, unallocated } from '../../domain/plan';
import { SAVE_ERROR } from '../month/fields';
import { adjustmentLine } from './format';
import { MonthEditor } from './MonthEditor';
import type { YM } from '../../domain/types';

export function AllocationTable() {
  const c = ctx.value!;
  const current = ymOf(today.value);
  const [fy, setFy] = useState(fiscalYearOf(current));
  const [editing, setEditing] = useState<YM | null>(null);
  const [error, setError] = useState<string | null>(null);
  const months = fiscalMonths(fy);
  const cats = [...data.value.categories].sort((a, b) => a.order - b.order);
  const plans = data.value.monthPlans;
  const hasPlan = (y: number) => plans.some((p) => fiscalYearOf(p.month) === y);
  const canCopy = !hasPlan(fy) && hasPlan(fy - 1);

  const copyPrev = async () => {
    setError(null);
    try {
      await setMonthPlans(copyFiscalYear(plans, fy - 1, fy));
    } catch {
      setError(SAVE_ERROR);
    }
  };
  const col = (m: YM) => (m === current ? ' current' : '');

  return (
    <div class="alloc">
      <div class="fy-switch">
        <button type="button" class="btn ghost" aria-label="前の年度" onClick={() => setFy(fy - 1)}>＜</button>
        <span class="fy-label">{fy}年度</span>
        <button type="button" class="btn ghost" aria-label="次の年度" onClick={() => setFy(fy + 1)}>＞</button>
      </div>
      {canCopy && <button type="button" class="btn wide" onClick={copyPrev}>前年度の配分をコピー</button>}
      {error && <p class="error" role="alert">{error}</p>}
      <div class="table-scroll">
        <table class="alloc-table">
          <thead>
            <tr>
              <th scope="col" class="row-head"><span class="visually-hidden">項目</span></th>
              {months.map((m) => (
                <th key={m} scope="col" data-testid={`month-col-${m}`} class={`month-col${col(m)}`}>
                  <button type="button" class="month-btn" onClick={() => setEditing(m)}>{Number(m.slice(5))}月</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cats.map((k) => (
              <tr key={k.id}>
                <th scope="row" class="row-head">{k.name}</th>
                {months.map((m) => {
                  const v = allocationsFor(c, m)[k.id];
                  return <td key={m} class={`num${col(m)}`} data-testid={`cell-${m}-${k.id}`}>{v === undefined ? '—' : formatYen(v)}</td>;
                })}
              </tr>
            ))}
            <tr>
              <th scope="row" class="row-head">未配分</th>
              {months.map((m) => {
                const v = unallocated(c, m);
                return <td key={m} class={`num${v < 0 ? ' negative' : ''}${col(m)}`} data-testid={`cell-${m}-unallocated`}>{formatYen(v)}</td>;
              })}
            </tr>
            <tr class="total-row">
              <th scope="row" class="row-head">合計</th>
              {months.map((m) => {
                const v = planTotal(c, m);
                return <td key={m} class={`num${v < 0 ? ' negative' : ''}${col(m)}`} data-testid={`cell-${m}-total`}>{formatYen(v)}</td>;
              })}
            </tr>
            <tr class="note-row">
              <th scope="row" class="row-head"><span class="visually-hidden">補足</span></th>
              {months.map((m) => {
                const adj = adjustmentFor(c, m);
                const over = overFree(c, m);
                return (
                  <td key={m} class={`note${col(m)}`} data-testid={`note-${m}`}>
                    {adj !== 0 && <div class={adj < 0 ? 'negative' : ''}>{adjustmentLine(adj)}</div>}
                    {over > 0 && <div class="negative">自由に使える額を {formatYen(over)} 超えています</div>}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {editing && <MonthEditor month={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
