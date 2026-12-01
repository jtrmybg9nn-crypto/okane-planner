import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { completeOnboarding, data, initStore, savePlannedExpense, today } from '../../src/state/store';
import { currentBalance } from '../../src/domain/balance';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;

beforeEach(async () => {
  tab.value = 'ホーム';
  planView.value = '配分';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00+09:00'));
  db = await openAppDb(`plan-exp-test-${n++}`);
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
  fireEvent.click(screen.getByRole('button', { name: '予定出費' }));
};
const sheet = () => screen.getByRole('dialog');
const type = (label: string, v: string) => fireEvent.input(within(sheet()).getByLabelText(label), { target: { value: v } });
const click = (name: string) => fireEvent.click(within(sheet()).getByRole('button', { name }));
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const addOnce = (name = '旅行', amount = 30000, dueDate = '2027-02-15') =>
  savePlannedExpense({ name, amount, schedule: { type: 'once', dueDate } });

describe('planned expenses view', () => {
  test('empty state', () => {
    open();
    expect(screen.getByText('次の仕送り 2026年12月25日 ¥80,000')).toBeTruthy();
    expect(screen.getByText('予定出費はまだありません')).toBeTruthy();
    expect(screen.getByText('今月の自由に使える額 ¥40,000')).toBeTruthy();
  });

  test('一度きりの予定出費を登録すると今月の自由に使える額が減る', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '予定出費を追加' }));
    type('名前', '旅行');
    type('金額', '30000');
    click('一度きり');
    type('支払い日', '2027-02-15');
    click('保存');
    await closed();
    expect(screen.getByText('今月の積み立て ¥10,000')).toBeTruthy();
    expect(screen.getByText('今月の積み立て合計 ¥10,000')).toBeTruthy();
    expect(screen.getByText('今月の自由に使える額 ¥30,000')).toBeTruthy();
    expect(screen.getByText('支払い 2027年2月')).toBeTruthy();
    expect(screen.getByText('一度きり')).toBeTruthy();
    expect(screen.getByText('¥30,000')).toBeTruthy();
  });

  test('recurring registration shows interval and next due month', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '予定出費を追加' }));
    type('名前', '通学定期券');
    type('金額', '12000');
    type('間隔（ヶ月）', '6');
    type('最初の支払い日', '2026-08-15');
    click('保存');
    await closed();
    expect(data.value.plannedExpenses[0].schedule).toEqual({ type: 'recurring', intervalMonths: 6, firstDueDate: '2026-08-15' });
    expect(screen.getByText('6ヶ月ごと')).toBeTruthy();
    expect(screen.getByText('次の支払い 2027年2月')).toBeTruthy();
  });

  test('past once-expense is marked', async () => {
    await addOnce('古い', 5000, '2027-01-10');
    data.value = {
      ...data.value,
      plannedExpenses: data.value.plannedExpenses.map((p) => ({ ...p, schedule: { type: 'once' as const, dueDate: '2026-10-10' } })),
    };
    open();
    expect(screen.getByText('支払い 2026年10月（過ぎています）')).toBeTruthy();
  });

  test('rows sort by due month then name', async () => {
    await addOnce('B', 1000, '2027-03-01');
    await addOnce('A', 1000, '2027-03-05');
    await addOnce('C', 1000, '2027-01-05');
    open();
    const names = screen.getAllByTestId('pe-name').map((e) => e.textContent);
    expect(names).toEqual(['C', 'A', 'B']);
  });

  test('edit keeps the id and pre-fills', async () => {
    await addOnce();
    const id = data.value.plannedExpenses[0].id;
    open();
    fireEvent.click(screen.getByRole('button', { name: '編集' }));
    expect((within(sheet()).getByLabelText('名前') as HTMLInputElement).value).toBe('旅行');
    expect((within(sheet()).getByLabelText('金額') as HTMLInputElement).value).toBe('30000');
    expect((within(sheet()).getByLabelText('支払い日') as HTMLInputElement).value).toBe('2027-02-15');
    type('金額', '36000');
    click('保存');
    await closed();
    expect(data.value.plannedExpenses).toHaveLength(1);
    expect(data.value.plannedExpenses[0].id).toBe(id);
    expect(data.value.plannedExpenses[0].amount).toBe(36000);
  });

  test('two-step delete: やめる cancels, 削除する removes but keeps payment txns', async () => {
    await addOnce();
    open();
    fireEvent.click(screen.getByRole('button', { name: '支払った' }));
    click('記録する');
    await closed();
    fireEvent.click(screen.getByRole('button', { name: '編集' }));
    click('削除');
    expect(within(sheet()).getByText('これまでの支払いの記録は残ります')).toBeTruthy();
    click('やめる');
    expect(data.value.plannedExpenses).toHaveLength(1);
    click('削除');
    click('削除する');
    await closed();
    expect(data.value.plannedExpenses.filter((p) => !p.archivedFrom)).toHaveLength(0); // archived, not removed (R23)
    expect(data.value.plannedExpenses).toHaveLength(1);
    expect(screen.queryByTestId('pe-name')).toBeNull();
    expect(screen.getByText('予定出費はまだありません')).toBeTruthy();
    expect(data.value.txns.filter((t) => t.plannedExpenseId)).toHaveLength(1);
  });

  test('validation blocks saving', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '予定出費を追加' }));
    const save = within(sheet()).getByRole('button', { name: '保存' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    type('名前', '  ');
    type('金額', '30000');
    click('一度きり');
    type('支払い日', '2027-02-15');
    expect(save.disabled).toBe(true);
    type('名前', '旅行');
    type('金額', '0');
    expect(save.disabled).toBe(true);
    type('金額', '30000');
    expect(save.disabled).toBe(false);
    type('支払い日', '2026-11-30');
    fireEvent.click(save);
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('支払い日は今月以降の日付を選んでください');
    expect(data.value.plannedExpenses).toHaveLength(0);
  });

  test('save failure keeps the sheet and shows the message', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '予定出費を追加' }));
    type('名前', '旅行');
    type('金額', '30000');
    click('一度きり');
    type('支払い日', '2027-02-15');
    db.close();
    click('保存');
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
    expect((within(sheet()).getByLabelText('名前') as HTMLInputElement).value).toBe('旅行');
  });
});

describe('pay sheet', () => {
  test('支払ったを押すと予定出費の支払いとして記録され、今月あと使える額は変わらない', async () => {
    await savePlannedExpense({ name: '通学定期券', amount: 12000, schedule: { type: 'once', dueDate: '2027-02-15' } });
    render(<App />);
    const remaining = screen.getByTestId('remaining').textContent;
    const before = currentBalance(data.value.settings!, data.value.txns);
    fireEvent.click(screen.getByRole('tab', { name: '計画' }));
    fireEvent.click(screen.getByRole('button', { name: '予定出費' }));
    fireEvent.click(screen.getByRole('button', { name: '支払った' }));
    expect(within(sheet()).getByText('予定出費：通学定期券')).toBeTruthy();
    expect((within(sheet()).getByLabelText('金額') as HTMLInputElement).value).toBe('12000');
    type('金額', '11000');
    click('記録する');
    await closed();
    const t = data.value.txns.find((x) => x.plannedExpenseId)!;
    expect(t).toMatchObject({ kind: 'expense', amount: 11000, source: 'manual', method: 'cash', date: '2026-12-10' });
    expect(t.categoryId).toBeUndefined();
    expect(t.plannedExpenseId).toBe(data.value.plannedExpenses[0].id);
    expect(screen.getByRole('status').textContent).toBe('通学定期券 ¥11,000 を記録しました');
    expect(currentBalance(data.value.settings!, data.value.txns)).toBe(before - 11000);
    fireEvent.click(screen.getByRole('tab', { name: 'ホーム' }));
    expect(screen.getByTestId('remaining').textContent).toBe(remaining);
  });

  test('date outside bounds is blocked', async () => {
    await addOnce();
    open();
    fireEvent.click(screen.getByRole('button', { name: '支払った' }));
    type('日付', '2026-12-11');
    click('記録する');
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('日付は出発日から今日までの範囲で選んでください');
    expect(data.value.txns.filter((x) => x.plannedExpenseId)).toHaveLength(0);
  });

  test('save failure keeps the sheet', async () => {
    await addOnce();
    open();
    fireEvent.click(screen.getByRole('button', { name: '支払った' }));
    db.close();
    click('記録する');
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
  });
});
