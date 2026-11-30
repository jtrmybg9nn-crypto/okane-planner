import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { loadAll } from '../../src/db/db';
import { completeOnboarding, data, initStore, saveGoal, savePlannedExpense, today } from '../../src/state/store';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';
import { resetDismissed } from '../../src/ui/home/banners';
import { buildSegments, scaleX, scaleY } from '../../src/ui/forecast/chartGeometry';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;

beforeEach(async () => {
  tab.value = 'ホーム';
  planView.value = '配分';
  resetDismissed();
  db = await openAppDb(`forecast-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const open = () => {
  render(<App />);
  fireEvent.click(screen.getByRole('tab', { name: '見通し' }));
};
const bodyRows = () => document.querySelectorAll('.forecast-table tbody tr');
const rowOf = (label: string) => screen.getByText(label).closest('tr')!;

describe('forecast screen', () => {
  test('初期は設定の2年で24行、2年が選ばれている', () => {
    open();
    expect(screen.getByRole('heading', { name: '見通し' })).toBeTruthy();
    expect(bodyRows()).toHaveLength(24);
    expect(screen.getByRole('button', { name: '2年' }).className).toContain('active');
  });

  test('1年を選ぶと12行になり、forecastYears が保存される', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '1年' }));
    await waitFor(() => expect(bodyRows()).toHaveLength(12));
    expect(data.value.settings!.forecastYears).toBe(1);
    expect((await loadAll(db)).settings!.forecastYears).toBe(1);
  });

  test('3年を選ぶと36行', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '3年' }));
    await waitFor(() => expect(bodyRows()).toHaveLength(36));
  });

  test('目標日が5年より先なら目標月まで行が出る', async () => {
    await saveGoal({ month: '2033-03', targetBalance: 100000 });
    open();
    fireEvent.click(screen.getByRole('button', { name: '5年' }));
    await waitFor(() => expect(data.value.settings!.forecastYears).toBe(5));
    expect(screen.getByText('2033年3月')).toBeTruthy();
    expect(screen.queryByText('2033年4月')).toBeNull();
    expect(bodyRows()).toHaveLength(76);
  });

  test('予定出費の月に名前と金額が出る', async () => {
    await savePlannedExpense({ name: '通学定期券', amount: 12000, schedule: { type: 'once', dueDate: '2027-04-15' } });
    open();
    expect(within4(rowOf('2027年4月')).getByText('通学定期券 ¥12,000')).toBeTruthy();
  });

  test('残高がマイナスになる月の残高セルは negative、負の線分も出る', async () => {
    await savePlannedExpense({ name: '留学費用', amount: 900000, schedule: { type: 'once', dueDate: '2027-03-15' } });
    open();
    const cell = rowOf('2027年3月').querySelector('td.bal')!;
    expect(cell.className).toContain('negative');
    expect(cell.textContent).toMatch(/^−¥/);
    expect(document.querySelector('svg .negative')).toBeTruthy();
  });

  test('残高が足りている月は negative でない', () => {
    open();
    expect(rowOf('2026年12月').querySelector('td.bal')!.className).not.toContain('negative');
    expect(document.querySelector('svg line.negative')).toBeNull();
  });

  test('今月の行が強調され、新しい期の印が付く', () => {
    open();
    expect(rowOf('2026年12月').className).toContain('current');
    expect(within4(rowOf('2026年12月')).getByText('新しい期')).toBeTruthy();
    expect(within4(rowOf('2027年2月')).getByText('新しい期')).toBeTruthy();
    expect(within4(rowOf('2027年1月')).queryByText('新しい期')).toBeNull();
  });

  test('グラフに実線と破線がある', () => {
    today.value = '2027-01-10';
    open();
    const svg = screen.getByRole('img', { name: '残高の見通しのグラフ' });
    expect(svg.querySelector('.line-actual')).toBeTruthy();
    expect(svg.querySelector('.line-plan')).toBeTruthy();
    expect(svg.querySelector('.zero-line')).toBeTruthy();
    expect(svg.querySelector('.period-line')).toBeTruthy();
    expect(svg.querySelector('.goal-dot')).toBeNull();
  });

  test('目標があると長期目標の文言と点が出る', async () => {
    await saveGoal({ month: '2027-12', targetBalance: 100000 });
    open();
    expect(screen.getByText(/^長期目標：/)).toBeTruthy();
    expect(screen.getByRole('img', { name: '残高の見通しのグラフ' }).querySelector('.goal-dot')).toBeTruthy();
  });

  test('目標がなければ長期目標の行はない', () => {
    open();
    expect(screen.queryByText(/長期目標/)).toBeNull();
  });

  test('最初に開いたとき今月の行までスクロールし、期間切替では再スクロールしない', async () => {
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy;
    open();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.contexts[0]).toBe(rowOf('2026年12月'));
    fireEvent.click(screen.getByRole('button', { name: '3年' }));
    await waitFor(() => expect(bodyRows()).toHaveLength(36));
    expect(spy).toHaveBeenCalledTimes(1);
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  test('保存に失敗するとエラーが出る', async () => {
    open();
    db.close();
    fireEvent.click(screen.getByRole('button', { name: '4年' }));
    expect((await screen.findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
  });
});

describe('chart geometry', () => {
  const rows = [
    { month: '2026-11', kind: 'actual', balance: 100 },
    { month: '2026-12', kind: 'current', balance: -50 },
    { month: '2027-01', kind: 'plan', balance: 200 },
    { month: '2027-02', kind: 'plan', balance: 300 },
  ] as never;
  test('scales map range to the box and include 0', () => {
    expect(scaleX(0, 4, 100)).toBe(0);
    expect(scaleX(3, 4, 100)).toBe(100);
    expect(scaleY(300, -50, 300, 200)).toBe(0);
    expect(scaleY(-50, -50, 300, 200)).toBe(200);
  });
  test('segments: solid for actual/current ends, dashed for plan, negative flagged', () => {
    const segs = buildSegments(rows);
    expect(segs.map((s) => [s.plan, s.negative])).toEqual([[false, true], [true, true], [true, false]]);
  });
});

import { within } from '@testing-library/preact';
const within4 = (el: HTMLElement) => within(el);
