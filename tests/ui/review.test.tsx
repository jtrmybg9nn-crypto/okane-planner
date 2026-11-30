import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { addTxn, completeOnboarding, data, initStore, saveMonthPlan, today } from '../../src/state/store';
import { planTotal } from '../../src/domain/plan';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';
import { resetDismissed } from '../../src/ui/home/banners';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;

const planOf = (ym: string) => planTotal({
  settings: data.value.settings!, plannedExpenses: data.value.plannedExpenses,
  monthPlans: data.value.monthPlans, adjustments: data.value.adjustments,
}, ym);
const food = () => data.value.categories.find((c) => c.name === '食費')!.id;
const spend = (amount: number, date = '2026-12-15') =>
  addTxn({ date, kind: 'expense', amount, categoryId: food(), method: 'cash', source: 'manual' });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-02-05T12:00:00+09:00'));
  tab.value = 'ホーム';
  planView.value = '配分';
  resetDismissed();
  db = await openAppDb(`review-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const toReview = () => {
  fireEvent.click(screen.getByRole('tab', { name: '計画' }));
  fireEvent.click(screen.getByRole('button', { name: '振り返り' }));
};

describe('review', () => {
  test('期が終わるとホームに振り返りの案内が出て、後回しにしても記録できる', async () => {
    today.value = '2027-02-05';
    render(<App />);
    expect(screen.getByText('12〜1月の振り返りができます（先に残高を合わせておくと正確になります）')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: '閉じる' })[0]);
    expect(screen.queryByText(/の振り返りができます/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '食費' }));
    await waitFor(() => expect(data.value.txns.some((t) => t.date === '2027-02-05' && t.amount === 1)).toBe(true));
  });

  test('余りを繰り越すと次の期の計画合計が増える', async () => {
    await spend(76999);
    today.value = '2027-02-05';
    const before2 = planOf('2027-02');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '振り返る' }));
    expect(screen.getByText('12〜1月の振り返り')).toBeTruthy();
    expect(screen.getByText('余り ¥3,001')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('次の期に繰り越す'));
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(data.value.reviews).toHaveLength(1));
    expect(planOf('2027-02')).toBe(before2 + 1501);
    expect(planOf('2027-03')).toBe(before2 + 1500);
    expect(screen.getByText('12〜1月の振り返りを確定しました')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '次の期の計画を確認する' }));
    expect(screen.getByRole('dialog', { name: '2027年2月の計画' })).toBeTruthy();
    expect(screen.getByText('繰越 +¥1,501')).toBeTruthy();
  });

  test('超過は取り戻しを選べて、負の調整が入る', async () => {
    await spend(83000);
    today.value = '2027-02-05';
    render(<App />);
    toReview();
    expect(screen.getByText('超過 ¥3,000')).toBeTruthy();
    expect(screen.getByText('超過の扱い')).toBeTruthy();
    expect((screen.getByLabelText('そのまま受け入れる') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText('次の期で取り戻す'));
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(data.value.adjustments.map((a) => a.amount)).toEqual([-1500, -1500]));
  });

  test('差額 0 なら選択がなく save で保存される', async () => {
    await spend(80000);
    today.value = '2027-02-05';
    render(<App />);
    toReview();
    expect(screen.getByText('計画どおり')).toBeTruthy();
    expect(screen.queryByText('余りの扱い')).toBeNull();
    expect(screen.queryByText('超過の扱い')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(data.value.reviews[0]?.choice).toBe('save'));
    expect(data.value.adjustments).toEqual([]);
  });

  test('2期たまっていると、1つ確定したあと次の期の案内が出る', async () => {
    today.value = '2027-04-05';
    render(<App />);
    expect(screen.getByText('12〜1月の振り返りができます（先に残高を合わせておくと正確になります）')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '振り返る' }));
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(data.value.reviews).toHaveLength(1));
    fireEvent.click(screen.getByRole('tab', { name: 'ホーム' }));
    expect(screen.getByText('2〜3月の振り返りができます（先に残高を合わせておくと正確になります）')).toBeTruthy();
  });

  test('確定したあとで過去の月の計画を直すと、履歴の数字も変わる', async () => {
    await spend(76999);
    today.value = '2027-02-05';
    render(<App />);
    toReview();
    fireEvent.input(screen.getByLabelText('メモ'), { target: { value: 'よくできた' } });
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(data.value.reviews).toHaveLength(1));
    const hist = screen.getByRole('button', { name: /2026年12月〜2027年1月/ });
    expect(hist.textContent).toContain('貯金に回す');
    expect(hist.textContent).toContain('余り ¥3,001');
    await saveMonthPlan({ month: '2026-12', total: 50000, allocations: {} });
    await waitFor(() => expect(screen.getByRole('button', { name: /2026年12月〜2027年1月/ }).textContent).toContain('余り ¥13,001'));
    fireEvent.click(screen.getByRole('button', { name: /2026年12月〜2027年1月/ }));
    const dlg = screen.getByRole('dialog', { name: '12〜1月の振り返り' });
    expect(within(dlg).getByText('選んだ扱い：貯金に回す')).toBeTruthy();
    expect(within(dlg).getByText('メモ：よくできた')).toBeTruthy();
  });

  test('履歴に確定時の繰越が固定で表示される', async () => {
    await spend(76999);
    today.value = '2027-02-05';
    render(<App />);
    toReview();
    fireEvent.click(screen.getByLabelText('次の期に繰り越す'));
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(data.value.reviews).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: /2026年12月〜2027年1月/ }));
    expect(screen.getByText('確定時に決めた繰越 +¥3,001')).toBeTruthy();
  });

  test('仕送りを受け取ったを押すと収入が記録され、次回の日付が2ヶ月進む', async () => {
    today.value = '2026-12-26';
    render(<App />);
    expect(screen.getByText('仕送り ¥80,000 を受け取りましたか？')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '受け取った' }));
    await waitFor(() => expect(data.value.settings!.income.nextDate).toBe('2027-02-25'));
    expect(data.value.txns.filter((t) => t.source === 'allowance')).toHaveLength(1);
    expect(screen.queryByText(/受け取りましたか/)).toBeNull();
  });

  test('バックアップの案内は30日たつまで出ない', () => {
    today.value = '2026-12-30';
    render(<App />);
    expect(screen.queryByText('前回のバックアップから30日以上たっています')).toBeNull();
    cleanup();
    today.value = '2027-01-09';
    render(<App />);
    expect(screen.getByText('前回のバックアップから30日以上たっています')).toBeTruthy();
  });

  test('保存に失敗すると画面とメッセージが残る', async () => {
    today.value = '2027-02-05';
    render(<App />);
    toReview();
    fireEvent.input(screen.getByLabelText('メモ'), { target: { value: 'メモ' } });
    db.close();
    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    expect((await screen.findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
    expect((screen.getByLabelText('メモ') as HTMLInputElement).value).toBe('メモ');
    expect(data.value.reviews).toHaveLength(0);
  });
});
