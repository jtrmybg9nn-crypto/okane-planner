import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import {
  addTxn, completeOnboarding, data, deletePlannedExpense, initStore, restore, savePlannedExpense, saveSettings, today,
} from '../../src/state/store';
import { exportBackup } from '../../src/db/backup';
import { forecast } from '../../src/domain/forecast';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';
import { resetDismissed } from '../../src/ui/home/banners';

let n = 0;
const cell = (month: string) => screen.getByTestId(`cell-${month}-total`).textContent;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-02-05T12:00:00+09:00'));
  tab.value = 'ホーム';
  planView.value = '配分';
  resetDismissed();
  const db = await openAppDb(`history-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
  const food = data.value.categories.find((c) => c.name === '食費')!.id;
  await addTxn({ date: '2026-12-15', kind: 'expense', amount: 70000, categoryId: food, method: 'cash', source: 'manual' });
  today.value = '2027-02-05';
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('dated target (R23, scenario C)', () => {
  test('changing 月の目安 leaves a pending review and past columns alone; now and later follow the new target', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '計画' }));
    expect(cell('2026-12')).toBe('¥40,000');
    expect(cell('2027-02')).toBe('¥40,000');
    await saveSettings({ ...data.value.settings!, monthlyTarget: 30000 });
    expect(cell('2026-12')).toBe('¥40,000');
    expect(cell('2027-01')).toBe('¥40,000');
    expect(cell('2027-02')).toBe('¥30,000');
    expect(cell('2027-03')).toBe('¥30,000');
    fireEvent.click(screen.getByRole('button', { name: '振り返り' }));
    expect(screen.getByText('計画 ¥80,000 / 実績 ¥70,000')).toBeTruthy();
    expect(screen.getByText('余り ¥10,000')).toBeTruthy();
  });
});

describe('archived planned expenses (R23)', () => {
  const sched = { type: 'once', dueDate: '2027-01-20' } as const;
  beforeEach(async () => {
    today.value = '2026-12-10';
    await savePlannedExpense({ name: '定期券', amount: 30000, schedule: sched });
    await addTxn({ date: '2027-01-20', kind: 'expense', amount: 30000, plannedExpenseId: data.value.plannedExpenses[0].id, method: 'cash', source: 'manual' });
    today.value = '2027-02-05';
  });

  test('deleting a paid expense leaves past plan totals and the review unchanged', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '計画' }));
    const before = [cell('2026-12'), cell('2027-01'), cell('2027-02')];
    expect(before).toEqual(['¥25,000', '¥25,000', '¥40,000']);
    await deletePlannedExpense(data.value.plannedExpenses[0].id);
    expect([cell('2026-12'), cell('2027-01'), cell('2027-02')]).toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: '振り返り' }));
    expect(screen.getByText('計画 ¥50,000 / 実績 ¥70,000')).toBeTruthy();
    expect(screen.getByText('定期券（1月）')).toBeTruthy();
    expect(screen.getByText('予定 ¥30,000 / 支払い ¥30,000')).toBeTruthy();
  });

  test('it leaves the list and future forecast months; the payment row still shows the name', async () => {
    const sched2 = { type: 'once', dueDate: '2027-06-20' } as const;
    await savePlannedExpense({ name: '合宿', amount: 40000, schedule: sched2 });
    const camp = data.value.plannedExpenses.find((p) => p.name === '合宿')!;
    const rowsOf = () => forecast({ data: data.value as never, today: '2027-02-05', months: 6 });
    expect(rowsOf().some((r) => r.plannedPayments.some((p) => p.name === '合宿'))).toBe(true);
    await deletePlannedExpense(camp.id);
    await deletePlannedExpense(data.value.plannedExpenses.find((p) => p.name === '定期券')!.id);
    expect(rowsOf().some((r) => r.plannedPayments.some((p) => p.name === '合宿'))).toBe(false);
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '計画' }));
    fireEvent.click(screen.getByRole('button', { name: '予定出費' }));
    expect(screen.queryByText('合宿')).toBeNull();
    expect(screen.queryByText('定期券')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '今月' }));
    cleanup();
    today.value = '2027-01-25';
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '今月' }));
    expect(screen.getByTestId('txn-row').textContent).toContain('定期券');
  });
});

describe('v1 backups without the new fields', () => {
  test('restore and behave as before', async () => {
    const s = data.value.settings!;
    expect(s.targetHistory).toBeUndefined();
    const text = exportBackup(data.value, new Date());
    expect(text).not.toContain('targetHistory');
    expect(text).not.toContain('archivedFrom');
    await restore(text);
    const rows = forecast({ data: data.value as never, today: '2027-02-05', months: 2 });
    expect(rows.map((r) => r.kind)).toEqual(['actual', 'actual', 'current', 'plan']);
    expect(data.value.settings!.monthlyTarget).toBe(40000);
  });
});
