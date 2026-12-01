import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { addTxn, completeOnboarding, data, initStore, saveMonthPlan, today } from '../../src/state/store';
import { App } from '../../src/ui/App';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;
const cat = (name: string) => data.value.categories.find((c) => c.name === name)!;
const expense = (name: string, amount: number, date = '2026-12-05', memo?: string) =>
  addTxn({ date, kind: 'expense', amount, categoryId: cat(name).id, method: 'cash', source: 'manual', ...(memo ? { memo } : {}) });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00+09:00'));
  db = await openAppDb(`month-test-${n++}`);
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
  fireEvent.click(screen.getByRole('tab', { name: '今月' }));
};
const value = (label: string) => screen.getByText(label).nextElementSibling!.textContent;
const sheet = () => screen.getByRole('dialog');

describe('month screen', () => {
  test('summary numbers with one allocation', async () => {
    await saveMonthPlan({ month: '2026-12', allocations: { [cat('食費').id]: 30000 } });
    await expense('食費', 5000);
    await expense('日用品', 500);
    open();
    expect(value('今月の計画')).toBe('¥40,000');
    expect(value('使った額')).toBe('¥5,500');
    expect(value('あと使える額')).toBe('¥34,500');
    expect(value('未配分の残り')).toBe('¥9,500');
    const food = screen.getByTestId(`cat-${cat('食費').id}`);
    expect(food.textContent).toContain('あと ¥25,000');
    expect(within(screen.getByTestId(`cat-${cat('日用品').id}`)).queryByText(/あと/)).toBeNull();
  });

  test('over-allocation turns the number negative', async () => {
    await saveMonthPlan({ month: '2026-12', allocations: { [cat('食費').id]: 1000 } });
    await expense('食費', 1500);
    open();
    const left = within(screen.getByTestId(`cat-${cat('食費').id}`)).getByText('あと −¥500');
    expect(left.className).toContain('negative');
  });

  test('使途不明 row is hidden until it has spending', async () => {
    open();
    expect(screen.queryByTestId(`cat-${cat('使途不明').id}`)).toBeNull();
    cleanup();
    await expense('使途不明', 300);
    open();
    expect(screen.getByTestId(`cat-${cat('使途不明').id}`)).toBeTruthy();
  });

  test('records newest first, income shows +¥', async () => {
    await expense('食費', 650, '2026-12-03', 'パン');
    await expense('日用品', 200, '2026-12-08');
    await addTxn({ date: '2026-12-06', kind: 'income', amount: 80000, method: 'cash', source: 'manual' });
    open();
    const rows = screen.getAllByTestId('txn-row').map((r) => r.textContent);
    expect(rows[0]).toContain('12/8');
    expect(rows[1]).toContain('+¥80,000');
    expect(rows[1]).toContain('収入');
    expect(rows[2]).toContain('12/3');
    expect(rows[2]).toContain('パン');
    expect(rows[2]).toContain('¥650');
  });

  test('記録の金額を直すと、あと使える額が変わる', async () => {
    await expense('食費', 650);
    open();
    expect(value('あと使える額')).toBe('¥39,350');
    fireEvent.click(screen.getByTestId('txn-row'));
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '1000' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(data.value.txns[0].amount).toBe(1000);
    expect(value('あと使える額')).toBe('¥39,000');
  });

  test('category, method and memo can be changed', async () => {
    await expense('食費', 650);
    open();
    fireEvent.click(screen.getByTestId('txn-row'));
    fireEvent.input(within(sheet()).getByLabelText('カテゴリ'), { target: { value: cat('交際').id } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'PayPay' }));
    fireEvent.input(within(sheet()).getByLabelText('メモ'), { target: { value: '飲み会' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(data.value.txns[0]).toMatchObject({ categoryId: cat('交際').id, method: 'paypay', memo: '飲み会' });
  });

  test('削除すると一覧から消える (two-step)', async () => {
    await expense('食費', 650);
    open();
    fireEvent.click(screen.getByTestId('txn-row'));
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'やめる' }));
    expect(data.value.txns).toHaveLength(1);
    expect(within(sheet()).queryByRole('button', { name: '削除する' })).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除する' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(0));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByTestId('txn-row')).toBeNull();
  });

  test('日付は出発日より前を選べない', async () => {
    await expense('食費', 650);
    open();
    fireEvent.click(screen.getByTestId('txn-row'));
    const d = within(sheet()).getByLabelText('日付') as HTMLInputElement;
    expect(d.min).toBe(data.value.settings!.startDate);
    expect(d.max).toBe('2026-12-10');
    fireEvent.input(d, { target: { value: '2026-11-01' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('日付は出発日から今日までの範囲で選んでください');
    expect(data.value.txns[0].date).toBe('2026-12-05');
  });

  test('save failure keeps the sheet open with a message', async () => {
    await expense('食費', 650);
    open();
    fireEvent.click(screen.getByTestId('txn-row'));
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '900' } });
    db.close();
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
    expect((within(sheet()).getByLabelText('金額') as HTMLInputElement).value).toBe('900');
  });

  test('delete failure keeps the sheet open with a message', async () => {
    await expense('食費', 650);
    open();
    fireEvent.click(screen.getByTestId('txn-row'));
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除' }));
    db.close();
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除する' }));
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('削除できませんでした');
    expect(data.value.txns).toHaveLength(1);
  });

  test('income: recorded with source manual, shown as +¥', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '収入を記録' }));
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '12000' } });
    fireEvent.input(within(sheet()).getByLabelText('メモ'), { target: { value: 'バイト' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(data.value.txns[0]).toMatchObject({ kind: 'income', amount: 12000, date: '2026-12-10', source: 'manual', method: 'cash', memo: 'バイト' });
    expect(screen.getByTestId('txn-row').textContent).toContain('+¥12,000');
  });

  test('income date out of range is blocked', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '収入を記録' }));
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '500' } });
    fireEvent.input(within(sheet()).getByLabelText('日付'), { target: { value: '2026-12-20' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('日付は出発日から今日までの範囲で選んでください');
    expect(data.value.txns).toHaveLength(0);
  });

  test('income save failure keeps the sheet open', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '収入を記録' }));
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '500' } });
    db.close();
    fireEvent.click(within(sheet()).getByRole('button', { name: '記録する' }));
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
    expect((within(sheet()).getByLabelText('金額') as HTMLInputElement).value).toBe('500');
  });

  test('残高を合わせる: 確定は、どれか1つ入力するまで押せない', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '残高を合わせる' }));
    const ok = within(sheet()).getByRole('button', { name: '確定' }) as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    fireEvent.input(within(sheet()).getByLabelText('PayPay'), { target: { value: '0' } });
    expect(ok.disabled).toBe(false);
    fireEvent.input(within(sheet()).getByLabelText('PayPay'), { target: { value: '' } });
    expect(ok.disabled).toBe(true);
  });

  test('残高合わせで差が出ると使途不明が記録され、メッセージが出る', async () => {
    await expense('食費', 650);
    open();
    fireEvent.click(screen.getByRole('button', { name: '残高を合わせる' }));
    expect(within(sheet()).getByTestId('app-balance').textContent).toBe('¥49,350');
    fireEvent.input(within(sheet()).getByLabelText('財布の現金'), { target: { value: '8150' } });
    fireEvent.input(within(sheet()).getByLabelText('口座'), { target: { value: '40000' } });
    expect(within(sheet()).getByTestId('reconcile-total').textContent).toBe('¥48,150');
    fireEvent.click(within(sheet()).getByRole('button', { name: '確定' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status').textContent).toBe('記録との差 −1,200円を使途不明として記録しました');
    const unknown = data.value.txns.find((t) => t.source === 'reconcile')!;
    expect(unknown.amount).toBe(1200);
    expect(unknown.categoryId).toBe(cat('使途不明').id);
  });

  test('reconcile failure shows a message in the sheet', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '残高を合わせる' }));
    fireEvent.input(within(sheet()).getByLabelText('財布の現金'), { target: { value: '100' } });
    db.close();
    fireEvent.click(within(sheet()).getByRole('button', { name: '確定' }));
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('残高を合わせられませんでした');
  });

  test('reconcile txn is read-only with delete only', async () => {
    await addTxn({ date: '2026-12-09', kind: 'expense', amount: 200, categoryId: cat('使途不明').id, method: 'cash', source: 'reconcile' });
    open();
    fireEvent.click(screen.getByTestId('txn-row'));
    expect(within(sheet()).queryByRole('button', { name: '保存' })).toBeNull();
    expect(within(sheet()).queryByLabelText('金額')).toBeNull();
    expect(within(sheet()).getByRole('button', { name: '削除' })).toBeTruthy();
  });
});

describe('records of other months (R26)', () => {
  const goToNextMonth = async () => {
    await expense('食費', 1200, '2026-12-20', '先月の分');
    today.value = '2027-01-10';
    vi.setSystemTime(new Date('2027-01-10T12:00:00+09:00'));
    open();
  };

  test('the list has a heading and a month switcher, defaulting to the current month', async () => {
    await goToNextMonth();
    expect(screen.getByRole('heading', { name: '記録' })).toBeTruthy();
    expect(screen.getByText('2027年1月')).toBeTruthy();
    expect(screen.queryAllByTestId('txn-row')).toHaveLength(0);
    expect((screen.getByRole('button', { name: '次の月' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '前の月' }) as HTMLButtonElement).disabled).toBe(false);
  });

  test('last month is reachable, editable and deletable; the summary stays on the current month', async () => {
    await goToNextMonth();
    fireEvent.click(screen.getByRole('button', { name: '前の月' }));
    expect(screen.getByText('2026年12月')).toBeTruthy();
    expect((screen.getByRole('button', { name: '前の月' }) as HTMLButtonElement).disabled).toBe(true);
    expect(value('使った額')).toBe('¥0');
    const row = screen.getByTestId('txn-row');
    expect(row.textContent).toContain('先月の分');
    fireEvent.click(row);
    fireEvent.input(within(sheet()).getByLabelText('金額'), { target: { value: '1500' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(data.value.txns[0].amount).toBe(1500));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('txn-row').textContent).toContain('¥1,500');
    fireEvent.click(screen.getByTestId('txn-row'));
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: '削除する' }));
    await waitFor(() => expect(data.value.txns).toHaveLength(0));
    fireEvent.click(screen.getByRole('button', { name: '次の月' }));
    expect(screen.getByText('2027年1月')).toBeTruthy();
  });
});
