import { useState } from 'preact/hooks';
import { ctx, data, today } from '../../state/store';
import { formatYen } from '../../domain/money';
import { addMonths, ymOf } from '../../domain/month';
import {
  allocationsFor, dailySpent, planTotal, remainingThisMonth, spentByCategory, unallocated,
} from '../../domain/plan';
import type { Txn, YM } from '../../domain/types';
import { formatYM } from '../plan/format';
import { IncomeSheet } from './IncomeSheet';
import { ReconcileSheet } from './ReconcileSheet';
import { TxnEditSheet } from './TxnEditSheet';

type Modal = { kind: 'edit'; id: string } | { kind: 'income' } | { kind: 'reconcile' } | null;

const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function MonthScreen() {
  const c = ctx.value;
  const [modal, setModal] = useState<Modal>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [shown, setShown] = useState<YM | null>(null);
  if (!c || !data.value.settings) return null;

  const { txns, categories, plannedExpenses } = data.value;
  const month = ymOf(today.value);
  const spent = spentByCategory(txns, month);
  const alloc = allocationsFor(c, month);
  const unplannedSpend = Object.entries(spent)
    .filter(([id]) => alloc[id] === undefined)
    .reduce((s, [, v]) => s + v, 0);
  const free = unallocated(c, month) - unplannedSpend;
  const remaining = remainingThisMonth(c, txns, month);
  const cls = (n: number, base: string) => (n < 0 ? `${base} negative` : base);

  const catName = (id?: string) => categories.find((x) => x.id === id)?.name ?? '';
  const labelOf = (t: Txn) =>
    t.kind === 'income' ? '収入'
      : t.plannedExpenseId ? plannedExpenses.find((p) => p.id === t.plannedExpenseId)?.name ?? '予定出費'
      : catName(t.categoryId);
  const amountText = (t: Txn) => (t.kind === 'income' ? `+${formatYen(t.amount)}` : formatYen(t.amount));

  const first = ymOf(data.value.settings.startDate);
  const listMonth = shown !== null && shown >= first && shown <= month ? shown : month;
  const rows = txns
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => ymOf(t.date) === listMonth)
    .sort((a, b) => (a.t.date === b.t.date ? b.i - a.i : a.t.date < b.t.date ? 1 : -1))
    .map(({ t }) => t);

  const visibleCats = categories
    .filter((x) => x.system !== 'unknown' || (spent[x.id] ?? 0) !== 0 || alloc[x.id] !== undefined)
    .sort((a, b) => a.order - b.order);

  const edit = modal?.kind === 'edit' ? txns.find((t) => t.id === modal.id) : undefined;
  const openModal = (m: Modal) => { setMessage(null); setModal(m); };
  const close = () => setModal(null);

  return (
    <section class="screen month">
      <h1 class="screen-title">今月</h1>
      <div class="stats">
        <div class="stat"><span class="stat-label">今月の計画</span><span class="stat-value">{formatYen(planTotal(c, month))}</span></div>
        <div class="stat"><span class="stat-label">使った額</span><span class="stat-value">{formatYen(dailySpent(txns, month))}</span></div>
        <div class="stat"><span class="stat-label">あと使える額</span><span class={cls(remaining, 'stat-value')}>{formatYen(remaining)}</span></div>
        <div class="stat"><span class="stat-label">未配分の残り</span><span class={cls(free, 'stat-value')}>{formatYen(free)}</span></div>
      </div>

      <ul class="cat-list">
        {visibleCats.map((cat) => {
          const s = spent[cat.id] ?? 0;
          const a = alloc[cat.id];
          return (
            <li key={cat.id} class="cat-row" data-testid={`cat-${cat.id}`}>
              <div class="cat-line">
                <span>{cat.name}</span>
                <span class="cat-amounts">
                  <span>{formatYen(s)}</span>
                  {a !== undefined && <span class={cls(a - s, 'cat-left')}>あと {formatYen(a - s)}</span>}
                </span>
              </div>
              {a !== undefined && (
                <div class="bar" aria-hidden="true">
                  <div
                    class={s > a ? 'bar-fill over' : 'bar-fill'}
                    style={{ width: `${a > 0 ? Math.max(0, Math.min(100, (s / a) * 100)) : s > 0 ? 100 : 0}%` }}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {message && <p class="notice" role="status">{message}</p>}

      <div class="row">
        <button type="button" class="btn" onClick={() => openModal({ kind: 'income' })}>収入を記録</button>
        <button type="button" class="btn" onClick={() => openModal({ kind: 'reconcile' })}>残高を合わせる</button>
      </div>

      <h2 class="section-title">記録</h2>
      <div class="fy-switch">
        <button
          type="button" class="btn ghost" aria-label="前の月" disabled={listMonth <= first}
          onClick={() => setShown(addMonths(listMonth, -1))}
        >＜</button>
        <span class="fy-label">{formatYM(listMonth)}</span>
        <button
          type="button" class="btn ghost" aria-label="次の月" disabled={listMonth >= month}
          onClick={() => setShown(addMonths(listMonth, 1))}
        >＞</button>
      </div>

      <ul class="txn-list">
        {rows.map((t) => (
          <li key={t.id}>
            <button type="button" class="txn-row" data-testid="txn-row" onClick={() => openModal({ kind: 'edit', id: t.id })}>
              <span class="txn-date">{shortDate(t.date)}</span>
              <span class="txn-label">
                {labelOf(t)}
                {t.memo && <span class="muted txn-memo"> {t.memo}</span>}
              </span>
              <span class={t.kind === 'income' ? 'txn-amount income' : 'txn-amount'}>{amountText(t)}</span>
            </button>
          </li>
        ))}
      </ul>

      {edit && <TxnEditSheet key={edit.id} txn={edit} label={labelOf(edit)} onClose={close} />}
      {modal?.kind === 'income' && <IncomeSheet onClose={close} />}
      {modal?.kind === 'reconcile' && (
        <ReconcileSheet onClose={close} onDone={(m) => { setMessage(m); close(); }} />
      )}
    </section>
  );
}
