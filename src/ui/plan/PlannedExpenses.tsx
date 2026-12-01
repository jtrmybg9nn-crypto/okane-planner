import { useState } from 'preact/hooks';
import { data, today } from '../../state/store';
import { formatYen } from '../../domain/money';
import { addMonths, ymOf } from '../../domain/month';
import { contributionFor, dueMonths, freeAmount, sinkingTotal } from '../../domain/sinkingFund';
import type { PlannedExpense, YM } from '../../domain/types';
import { formatDateJa, formatYM } from './format';
import { PaySheet } from './PaySheet';
import { PlannedExpenseSheet } from './PlannedExpenseSheet';

/** The due month shown for a row: next due month >= m for recurring, the due month for once. */
function shownDue(pe: PlannedExpense, m: YM): YM {
  const s = pe.schedule;
  if (s.type === 'once') return ymOf(s.dueDate);
  const first = ymOf(s.firstDueDate);
  if (first >= m) return first;
  return dueMonths(pe, m, addMonths(m, Math.max(1, s.intervalMonths)))[0] ?? first;
}

export function PlannedExpenses() {
  const settings = data.value.settings!;
  const pes = data.value.plannedExpenses.filter((pe) => pe.archivedFrom === undefined);
  const m = ymOf(today.value);
  const [editing, setEditing] = useState<PlannedExpense | 'new' | null>(null);
  const [paying, setPaying] = useState<PlannedExpense | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const free = freeAmount(settings, pes, m);
  const rows = pes
    .map((pe) => ({ pe, due: shownDue(pe, m) }))
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.pe.name < b.pe.name ? -1 : a.pe.name > b.pe.name ? 1 : 0));

  return (
    <section>
      <div class="pe-summary">
        <p class="pe-line">次の仕送り {formatDateJa(settings.income.nextDate)} {formatYen(settings.income.amount)}</p>
        <p class="pe-line">今月の積み立て合計 {formatYen(sinkingTotal(pes, m))}</p>
        <p class={`pe-line${free < 0 ? ' negative' : ''}`}>今月の自由に使える額 {formatYen(free)}</p>
      </div>
      <button type="button" class="btn primary wide" onClick={() => { setStatus(null); setEditing('new'); }}>予定出費を追加</button>
      {status && <p class="pe-status" role="status">{status}</p>}
      {rows.length === 0 && <p class="muted">予定出費はまだありません</p>}
      <ul class="pe-list">
        {rows.map(({ pe, due }) => {
          const s = pe.schedule;
          return (
            <li class="pe-row" key={pe.id}>
              <div class="pe-head">
                <span class="pe-name" data-testid="pe-name">{pe.name}</span>
                <span class="pe-amount">{formatYen(pe.amount)}</span>
              </div>
              <p class="pe-meta">{s.type === 'recurring' ? `${s.intervalMonths}ヶ月ごと` : '一度きり'}</p>
              <p class="pe-meta">
                {s.type === 'recurring'
                  ? `次の支払い ${formatYM(due)}`
                  : `支払い ${formatYM(due)}${due < m ? '（過ぎています）' : ''}`}
              </p>
              <p class="pe-meta">今月の積み立て {formatYen(contributionFor(pe, m))}</p>
              <div class="row">
                <button type="button" class="btn" onClick={() => { setStatus(null); setPaying(pe); }}>支払った</button>
                <button type="button" class="btn" onClick={() => { setStatus(null); setEditing(pe); }}>編集</button>
              </div>
            </li>
          );
        })}
      </ul>
      {editing && (
        <PlannedExpenseSheet pe={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      {paying && (
        <PaySheet
          pe={paying}
          onClose={() => setPaying(null)}
          onPaid={(msg) => { setPaying(null); setStatus(msg); }}
        />
      )}
    </section>
  );
}
