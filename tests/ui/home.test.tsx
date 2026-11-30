import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { completeOnboarding, data, initStore, saveSettings, today } from '../../src/state/store';
import { App } from '../../src/ui/App';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00+09:00'));
  db = await openAppDb(`home-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
  render(<App />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const press = (...keys: string[]) => keys.forEach((k) => fireEvent.click(screen.getByRole('button', { name: k })));
const amountText = () => screen.getByTestId('amount').textContent;

describe('home', () => {
  test('shows remaining and plan', () => {
    expect(screen.getByText('今月あと使える額')).toBeTruthy();
    expect(screen.getByTestId('remaining').textContent).toBe('¥40,000');
    expect(screen.getByText('（今月の計画 ¥40,000）')).toBeTruthy();
    expect(amountText()).toBe('¥0');
  });

  test('6 5 0 then 食費 records an expense', async () => {
    press('6', '5', '0');
    expect(amountText()).toBe('¥650');
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    const food = data.value.categories.find((c) => c.name === '食費')!;
    expect(data.value.txns[0]).toMatchObject({
      amount: 650, categoryId: food.id, method: 'cash', date: '2026-12-10', source: 'manual', kind: 'expense',
    });
    await waitFor(() => expect(screen.getByTestId('remaining').textContent).toBe('¥39,350'));
    expect(screen.getByText('食費 ¥650 を記録しました')).toBeTruthy();
    expect(amountText()).toBe('¥0');
  });

  test('PayPay toggle is used for the method', async () => {
    press('1', '0', '0');
    fireEvent.click(screen.getByRole('button', { name: 'PayPay' }));
    fireEvent.click(screen.getByRole('button', { name: '日用品' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    expect(data.value.txns[0].method).toBe('paypay');
  });

  test('取り消す removes the record', async () => {
    press('6', '5', '0');
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    fireEvent.click(await screen.findByRole('button', { name: '取り消す' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(0));
    expect(screen.queryByText('食費 ¥650 を記録しました')).toBeNull();
    expect(screen.getByTestId('remaining').textContent).toBe('¥40,000');
  });

  test('0円 does nothing', async () => {
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(data.value.txns).toHaveLength(0);
    expect(screen.queryByText(/を記録しました/)).toBeNull();
  });

  test('8th digit is ignored', () => {
    press('9', '9', '9', '9', '9', '9', '9');
    expect(amountText()).toBe('¥9,999,999');
    press('9');
    expect(amountText()).toBe('¥9,999,999');
  });

  test('00 near the limit is ignored as a whole', () => {
    press('1', '0', '0', '0', '0', '0');
    expect(amountText()).toBe('¥100,000');
    press('00');
    expect(amountText()).toBe('¥100,000');
    press('0');
    expect(amountText()).toBe('¥1,000,000');
    press('00');
    expect(amountText()).toBe('¥1,000,000');
  });

  test('backspace removes last digit', () => {
    press('1', '2', '3');
    press('⌫');
    expect(amountText()).toBe('¥12');
  });

  test('no 使途不明 button; categories in order', () => {
    expect(screen.queryByRole('button', { name: '使途不明' })).toBeNull();
    for (const name of ['食費', '日用品', '書籍', '衣服', '移動', '交流', '交際', 'その他'])
      expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  test('詳細 date overrides today and memo is stored', async () => {
    await saveSettings({ ...data.value.settings!, startDate: '2026-12-01' });
    fireEvent.click(screen.getByRole('button', { name: '詳細' }));
    const date = screen.getByLabelText('日付') as HTMLInputElement;
    expect(date.max).toBe('2026-12-10');
    expect(date.min).toBe('2026-12-01');
    fireEvent.input(date, { target: { value: '2026-12-05' } });
    fireEvent.input(screen.getByLabelText('メモ'), { target: { value: 'ラーメン' } });
    press('5', '0', '0');
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    expect(data.value.txns[0]).toMatchObject({ memo: 'ラーメン', date: '2026-12-05' });
  });

  test('date outside the range is not saved and shows an error', async () => {
    fireEvent.click(screen.getByRole('button', { name: '詳細' }));
    fireEvent.input(screen.getByLabelText('日付'), { target: { value: '2026-11-01' } });
    press('5', '0', '0');
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    expect((await screen.findByRole('alert')).textContent).toBe('日付は出発日から今日までの範囲で選んでください');
    expect(data.value.txns).toHaveLength(0);
    expect(amountText()).toBe('¥500');
    expect((screen.getByLabelText('日付') as HTMLInputElement).value).toBe('2026-11-01');
  });

  test('save failure restores the input and shows an error', async () => {
    fireEvent.click(screen.getByRole('button', { name: '詳細' }));
    fireEvent.input(screen.getByLabelText('メモ'), { target: { value: 'パン' } });
    press('3', '0', '0');
    db.close();
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    expect((await screen.findByRole('alert')).textContent).toBe('記録できませんでした。もう一度お試しください');
    expect(amountText()).toBe('¥300');
    expect((screen.getByLabelText('メモ') as HTMLInputElement).value).toBe('パン');
    expect(data.value.txns).toHaveLength(0);
  });

  test('undo failure keeps the toast and shows an error', async () => {
    press('3', '0', '0');
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(1));
    const undo = await screen.findByRole('button', { name: '取り消す' });
    db.close();
    fireEvent.click(undo);
    expect((await screen.findByRole('alert')).textContent).toBe('取り消せませんでした');
    expect(screen.getByRole('button', { name: '取り消す' })).toBeTruthy();
    expect(data.value.txns).toHaveLength(1);
  });
});
