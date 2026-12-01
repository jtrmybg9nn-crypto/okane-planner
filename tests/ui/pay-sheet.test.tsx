import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { completeOnboarding, data, initStore, savePlannedExpense, today } from '../../src/state/store';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';

let n = 0;

beforeEach(async () => {
  tab.value = 'ホーム';
  planView.value = '配分';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T12:00:00+09:00'));
  const db = await openAppDb(`pay-sheet-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
  today.value = '2026-12-28';
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const openPay = () => {
  render(<App />);
  fireEvent.click(screen.getByRole('tab', { name: '計画' }));
  fireEvent.click(screen.getByRole('button', { name: '予定出費' }));
  fireEvent.click(screen.getByRole('button', { name: '支払った' }));
};
const sheet = () => screen.getByRole('dialog');
const which = () => within(sheet()).getByLabelText('どの回の分ですか') as HTMLSelectElement;
const monthly = () => savePlannedExpense({
  name: '携帯代', amount: 8000, schedule: { type: 'recurring', intervalMonths: 1, firstDueDate: '2026-12-01' },
});

describe('PaySheet: which bill (R34)', () => {
  test('recurring: the select shows the suggested month', async () => {
    await monthly();
    openPay();
    expect(which().value).toBe('2027-01'); // 12-28 is 4 days from January's 01-01
    expect(within(which()).getByRole('option', { name: '2027年1月分' })).toBeTruthy();
  });
  test('the select follows the date until the user picks, then keeps the pick', async () => {
    await monthly();
    openPay();
    fireEvent.input(within(sheet()).getByLabelText('日付'), { target: { value: '2026-12-12' } });
    expect(which().value).toBe('2026-12');
    fireEvent.input(which(), { target: { value: '2027-01' } });
    fireEvent.input(within(sheet()).getByLabelText('日付'), { target: { value: '2026-12-15' } });
    expect(which().value).toBe('2027-01');
  });
  test('a picked month is stored as forMonth', async () => {
    await monthly();
    openPay();
    fireEvent.input(which(), { target: { value: '2027-02' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    expect(data.value.txns[0]).toMatchObject({ plannedExpenseId: expect.any(String), forMonth: '2027-02' });
  });
  test('the default suggestion is stored when the user does not touch the select', async () => {
    await monthly();
    openPay();
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    expect(data.value.txns[0].forMonth).toBe('2027-01');
  });
  test('one-time: no select; the due month is stored', async () => {
    await savePlannedExpense({ name: '旅行', amount: 30000, schedule: { type: 'once', dueDate: '2027-03-15' } });
    openPay();
    expect(within(sheet()).queryByLabelText('どの回の分ですか')).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    expect(data.value.txns[0].forMonth).toBe('2027-03');
  });
});
