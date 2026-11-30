import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import {
  completeOnboarding, data, initStore, saveMonthPlan, savePlannedExpense, saveReview, today,
} from '../../src/state/store';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;
const cat = (name: string) => data.value.categories.find((c) => c.name === name)!;

beforeEach(async () => {
  tab.value = 'ホーム';
  planView.value = '配分';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00+09:00'));
  db = await openAppDb(`plan-alloc-test-${n++}`);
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
};
const sheet = () => screen.getByRole('dialog');
const cell = (month: string, what: string) => screen.getByTestId(`cell-${month}-${what}`);
const openMonth = (label: string) => fireEvent.click(screen.getByRole('button', { name: label }));
const type = (label: string, v: string) => fireEvent.input(within(sheet()).getByLabelText(label), { target: { value: v } });
const review = (month: string, amount: number) =>
  saveReview(
    {
      period: { start: '2026-11', end: '2026-11' }, createdAt: '2026-12-01T00:00:00',
      result: {
        planTotal: 0, actualTotal: 0, diff: 0, income: 0, expense: 0, openingBalance: 0, closingBalance: 0,
        byCategory: [], unknownTotal: 0, planned: [],
      },
      choice: 'carry',
    },
    [{ sourcePeriodStart: '2026-11', month, amount }],
  );

describe('plan screen', () => {
  test('switcher has four views, 配分 by default', () => {
    open();
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    for (const v of ['配分', '予定出費', '目標', '振り返り']) expect(names).toContain(v);
    expect(screen.getByRole('button', { name: '配分' }).className).toContain('active');
    fireEvent.click(screen.getByRole('button', { name: '振り返り' }));
    expect(screen.getByText('振り返りを待っている期はありません')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('allocation table', () => {
  test('shows fiscal year, 12 months, category rows, 未配分 and 合計', () => {
    open();
    expect(screen.getByText('2026年度')).toBeTruthy();
    for (const m of ['4月', '12月', '3月']) expect(screen.getByRole('button', { name: m })).toBeTruthy();
    expect(cell('2026-12', cat('使途不明').id).textContent).toBe('—');
    expect(cell('2026-12', 'unallocated').textContent).toBe('¥40,000');
    expect(cell('2026-12', 'total').textContent).toBe('¥40,000');
    expect(screen.getByTestId('month-col-2026-12').className).toContain('current');
  });

  test('月の合計 30,000 と食費 15,000 で未配分 ¥15,000', async () => {
    open();
    openMonth('12月');
    type('月の計画合計', '30000');
    type('食費', '15000');
    expect(within(sheet()).getByTestId('editor-unallocated').textContent).toBe('未配分 ¥15,000');
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(cell('2026-12', cat('食費').id).textContent).toBe('¥15,000');
    expect(cell('2026-12', 'unallocated').textContent).toBe('¥15,000');
    expect(cell('2026-12', 'total').textContent).toBe('¥30,000');
    expect(data.value.monthPlans[0]).toEqual({ month: '2026-12', total: 30000, allocations: { [cat('食費').id]: 15000 } });
  });

  test('empty total follows 自由に使える額 and saves total undefined', async () => {
    open();
    openMonth('12月');
    const input = within(sheet()).getByLabelText('月の計画合計') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('40000');
    expect(sheet().textContent).toContain('自由に使える額 ¥40,000');
    type('食費', '10000');
    expect(within(sheet()).getByTestId('editor-unallocated').textContent).toBe('未配分 ¥30,000');
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect('total' in data.value.monthPlans[0] && data.value.monthPlans[0].total !== undefined).toBe(false);
    await savePlannedExpense({ name: '旅行', amount: 30000, schedule: { type: 'once', dueDate: '2027-02-15' } });
    await waitFor(() => expect(cell('2026-12', 'total').textContent).toBe('¥30,000'));
  });

  test('この配分を3月までコピー', async () => {
    open();
    openMonth('12月');
    type('月の計画合計', '30000');
    type('食費', '15000');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'この配分を3月までコピー' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    for (const m of ['2027-01', '2027-02', '2027-03']) {
      expect(cell(m, 'total').textContent).toBe('¥30,000');
      expect(cell(m, cat('食費').id).textContent).toBe('¥15,000');
    }
    expect(cell('2026-11', 'total').textContent).toBe('¥40,000');
  });

  test('invalid input disables save and copy', () => {
    open();
    openMonth('12月');
    type('食費', 'abc');
    expect((within(sheet()).getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(sheet()).getByRole('button', { name: 'この配分を3月までコピー' }) as HTMLButtonElement).disabled).toBe(true);
    type('食費', '-5');
    expect((within(sheet()).getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('past months can be edited', async () => {
    open();
    openMonth('4月');
    expect(sheet().getAttribute('aria-label')).toBe('2026年4月の計画');
    type('食費', '1000');
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(cell('2026-04', cat('食費').id).textContent).toBe('¥1,000'));
  });

  test('繰越 line from an adjustment, in table and editor', async () => {
    await review('2026-12', 3000);
    await review('2027-01', -2000);
    open();
    expect(cell('2026-12', 'total').textContent).toBe('¥43,000');
    expect(screen.getByTestId('note-2026-12').textContent).toContain('繰越 +¥3,000');
    expect(screen.getByTestId('note-2027-01').textContent).toContain('取り戻し −¥2,000');
    openMonth('12月');
    expect(sheet().textContent).toContain('繰越 +¥3,000');
    expect(within(sheet()).getByTestId('editor-unallocated').textContent).toBe('未配分 ¥43,000');
  });

  test('overFree message when the base total exceeds 自由に使える額', async () => {
    await saveMonthPlan({ month: '2026-12', total: 45000, allocations: {} });
    open();
    expect(screen.getByTestId('note-2026-12').textContent).toContain('自由に使える額を ¥5,000 超えています');
    expect(screen.getByTestId('note-2027-01').textContent).not.toContain('超えています');
  });

  test('fiscal year switching', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '次の年度' }));
    expect(screen.getByText('2027年度')).toBeTruthy();
    expect(screen.getByTestId('month-col-2027-04')).toBeTruthy();
    expect(screen.getByTestId('month-col-2027-04').className).not.toContain('current');
    fireEvent.click(screen.getByRole('button', { name: '前の年度' }));
    fireEvent.click(screen.getByRole('button', { name: '前の年度' }));
    expect(screen.getByText('2025年度')).toBeTruthy();
  });

  test('前年度の配分をコピー appears only with previous plans and empty year', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '次の年度' }));
    expect(screen.queryByRole('button', { name: '前年度の配分をコピー' })).toBeNull();
    cleanup();
    await saveMonthPlan({ month: '2026-12', total: 30000, allocations: { [cat('食費').id]: 15000 } });
    open();
    expect(screen.queryByRole('button', { name: '前年度の配分をコピー' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '次の年度' }));
    fireEvent.click(screen.getByRole('button', { name: '前年度の配分をコピー' }));
    await waitFor(() => expect(cell('2027-12', 'total').textContent).toBe('¥30,000'));
    expect(cell('2027-12', cat('食費').id).textContent).toBe('¥15,000');
    expect(screen.queryByRole('button', { name: '前年度の配分をコピー' })).toBeNull();
  });

  test('save failure keeps the sheet with a message', async () => {
    open();
    openMonth('12月');
    type('食費', '900');
    db.close();
    fireEvent.click(within(sheet()).getByRole('button', { name: '保存' }));
    expect((await within(sheet()).findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
    expect((within(sheet()).getByLabelText('食費') as HTMLInputElement).value).toBe('900');
  });
});
