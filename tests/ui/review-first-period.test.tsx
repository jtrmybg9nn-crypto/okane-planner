import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { addTxn, completeOnboarding, data, initStore, today } from '../../src/state/store';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';
import { resetDismissed } from '../../src/ui/home/banners';

let n = 0;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-05T12:00:00+09:00'));
  tab.value = 'ホーム';
  planView.value = '配分';
  resetDismissed();
  const db = await openAppDb(`review-first-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2027-01-25', amount: 80000, intervalMonths: 2 });
  const food = data.value.categories.find((c) => c.name === '食費')!.id;
  await addTxn({ date: '2026-12-15', kind: 'expense', amount: 38000, categoryId: food, method: 'cash', source: 'manual' });
  today.value = '2027-01-05';
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('first period is clipped to the start month (C1)', () => {
  test('banner and review count December only; carrying writes into the full next period', async () => {
    render(<App />);
    expect(screen.getByText('12月の振り返りができます（先に残高を合わせておくと正確になります）')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '振り返る' }));
    expect(screen.getByText('12月の振り返り')).toBeTruthy();
    expect(screen.getByText('計画 ¥40,000 / 実績 ¥38,000')).toBeTruthy();
    expect(screen.getByText('余り ¥2,000')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('次の期に繰り越す'));
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(data.value.reviews).toHaveLength(1));
    expect(data.value.reviews[0].period).toEqual({ start: '2026-11', end: '2026-12' });
    expect(data.value.adjustments.map((a) => [a.month, a.amount])).toEqual([['2027-01', 1000], ['2027-02', 1000]]);
    expect(screen.getByText('12月の振り返りを確定しました')).toBeTruthy();
    expect(screen.getByRole('button', { name: /2026年12月.*余り ¥2,000/ })).toBeTruthy();
  });
});
