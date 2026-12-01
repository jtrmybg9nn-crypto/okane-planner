import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { completeOnboarding, data, initStore, saveGoal, today } from '../../src/state/store';
import { forecast, forecastMonths } from '../../src/domain/forecast';
import { evaluateGoal } from '../../src/domain/goal';
import { formatYen } from '../../src/domain/money';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;

beforeEach(async () => {
  tab.value = 'ホーム';
  planView.value = '配分';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00+09:00'));
  db = await openAppDb(`plan-goal-test-${n++}`);
  today.value = '2026-12-01';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
  today.value = '2026-12-10';
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const open = () => {
  render(<App />);
  fireEvent.click(screen.getByRole('tab', { name: '計画' }));
  fireEvent.click(screen.getByRole('button', { name: '目標' }));
};
const type = (label: string, v: string) => fireEvent.input(screen.getByLabelText(label), { target: { value: v } });
const evalFor = (g: { month: string; targetBalance: number }) =>
  evaluateGoal(g, forecast({
    data: data.value as never, today: today.value,
    months: forecastMonths(data.value.settings!.forecastYears, g, today.value),
  }), today.value);

describe('goal view', () => {
  test('no goal shows hint', () => {
    open();
    expect(screen.getByText('卒業時などの目標残高を1つ決めておくと、達成できそうかが分かります')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '目標を削除' })).toBeNull();
  });

  test('目標が足りないと毎月の削減額が出る', async () => {
    open();
    type('目標の年月', '2029-03');
    type('目標残高', '5000000');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getByText('目標：2029年3月に ¥5,000,000')).toBeTruthy());
    const r = evalFor({ month: '2029-03', targetBalance: 5000000 });
    if (r.status !== 'short') throw new Error('expected short');
    expect(screen.getByText(`${formatYen(r.shortfall)} 足りない見込み。毎月あと ${formatYen(r.perMonth)} 減らせば届きます`)).toBeTruthy();
  });

  test('ahead goal', async () => {
    open();
    type('目標の年月', '2027-03');
    type('目標残高', '0');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    const r = evalFor({ month: '2027-03', targetBalance: 0 });
    if (r.status !== 'ahead') throw new Error('expected ahead');
    await waitFor(() => expect(screen.getByText(`このペースなら目標を ${formatYen(r.surplus)} 上回る見込み`)).toBeTruthy());
  });

  test('a month more than 20 years ahead is rejected (M9)', async () => {
    open();
    type('目標の年月', '2047-01');
    type('目標残高', '1000');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect((await screen.findByRole('alert')).textContent).toBe('目標の年月は20年先までにしてください');
    expect(data.value.goal).toBeNull();
    type('目標の年月', '2046-12');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(data.value.goal).toEqual({ month: '2046-12', targetBalance: 1000 }));
  });

  test('month before this month is rejected', async () => {
    open();
    type('目標の年月', '2026-11');
    type('目標残高', '1000');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect((await screen.findByRole('alert')).textContent).toBe('目標の年月は今月以降を選んでください');
    expect(data.value.goal).toBeNull();
  });

  test('pre-fills and the message updates after saving a new target', async () => {
    await saveGoal({ month: '2029-03', targetBalance: 0 });
    open();
    expect((screen.getByLabelText('目標残高') as HTMLInputElement).value).toBe('0');
    expect(screen.getByText(/上回る見込み/)).toBeTruthy();
    type('目標残高', '5000000');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getByText(/足りない見込み/)).toBeTruthy());
    expect(screen.queryByText(/上回る見込み/)).toBeNull();
  });

  test('two-step delete', async () => {
    await saveGoal({ month: '2029-03', targetBalance: 100000 });
    open();
    fireEvent.click(screen.getByRole('button', { name: '目標を削除' }));
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(data.value.goal).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '目標を削除' }));
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));
    await waitFor(() => expect(data.value.goal).toBeNull());
    expect(screen.getByText('卒業時などの目標残高を1つ決めておくと、達成できそうかが分かります')).toBeTruthy();
  });

  test('save failure shows message', async () => {
    open();
    type('目標の年月', '2029-03');
    type('目標残高', '1000');
    db.close();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect((await screen.findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
  });
});
