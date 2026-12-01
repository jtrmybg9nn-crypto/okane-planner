import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { completeOnboarding, data, initStore, today } from '../../src/state/store';
import { forecast } from '../../src/domain/forecast';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';
import { resetDismissed } from '../../src/ui/home/banners';

let n = 0;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-23T12:00:00+09:00'));
  tab.value = 'ホーム';
  planView.value = '配分';
  resetDismissed();
  const db = await openAppDb(`allowance-test-${n++}`);
  today.value = '2026-12-01';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
  today.value = '2026-12-23';
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const sheet = () => screen.getByRole('dialog');
const openIncome = () => {
  render(<App />);
  fireEvent.click(screen.getByRole('tab', { name: '今月' }));
  fireEvent.click(screen.getByRole('button', { name: '収入を記録' }));
};
const CHECK = '仕送りとして記録する（次の仕送り日が進みます）';

describe('allowance window (R25)', () => {
  test('受け取った two days early records one allowance and advances nextDate', async () => {
    render(<App />);
    expect(screen.getByText('仕送り ¥80,000 を受け取りましたか？')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '受け取った' }));
    await waitFor(() => expect(data.value.settings!.income.nextDate).toBe('2027-02-25'));
    expect(data.value.txns.filter((t) => t.source === 'allowance')).toHaveLength(1);
    expect(screen.queryByText(/受け取りましたか/)).toBeNull();
  });

  test('the banner is not shown eight days before', () => {
    today.value = '2026-12-17';
    render(<App />);
    expect(screen.queryByText(/受け取りましたか/)).toBeNull();
  });

  test('scenario D: 収入を記録 with the default checkbox records one allowance; forecast is not doubled', async () => {
    openIncome();
    const box = within(sheet()).getByLabelText(CHECK) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '80000' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(data.value.txns).toHaveLength(1);
    expect(data.value.txns[0]).toMatchObject({ kind: 'income', amount: 80000, source: 'allowance', date: '2026-12-23' });
    expect(data.value.settings!.income.nextDate).toBe('2027-02-25');
    const rows = forecast({ data: data.value as never, today: '2026-12-23', months: 3 });
    expect(rows.map((r) => [r.month, r.balance])).toEqual([['2026-12', 90000], ['2027-01', 50000], ['2027-02', 90000]]);
  });

  test('unchecked records a manual income and leaves nextDate', async () => {
    openIncome();
    fireEvent.click(within(sheet()).getByLabelText(CHECK));
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '5000' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    expect(data.value.txns[0].source).toBe('manual');
    expect(data.value.settings!.income.nextDate).toBe('2026-12-25');
  });

  test('no checkbox while the window is closed', () => {
    today.value = '2026-12-17';
    openIncome();
    expect(within(sheet()).queryByLabelText(CHECK)).toBeNull();
  });

  test('deleting the latest allowance record warns and rolls nextDate back', async () => {
    openIncome();
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '80000' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    await waitFor(() => expect(data.value.settings!.income.nextDate).toBe('2027-02-25'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByTestId('txn-row'));
    expect(within(sheet()).queryByText('次の仕送り日も1回分戻ります')).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除' }));
    expect(within(sheet()).getByText('次の仕送り日も1回分戻ります')).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除する' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(0));
    expect(data.value.settings!.income.nextDate).toBe('2026-12-25');
  });

  test('残高を合わせる shows a note while the window is open', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '今月' }));
    fireEvent.click(screen.getByRole('button', { name: '残高を合わせる' }));
    expect(within(sheet()).getByText('仕送りの受け取りがまだ記録されていません。受け取っていれば、先に記録してください')).toBeTruthy();
  });

  test('no reconcile note while the window is closed', () => {
    today.value = '2026-12-17';
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '今月' }));
    fireEvent.click(screen.getByRole('button', { name: '残高を合わせる' }));
    expect(within(sheet()).queryByText(/仕送りの受け取りがまだ/)).toBeNull();
  });
});
