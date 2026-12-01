import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { openAppDb } from '../../src/db/db';
import { data, initStore, today } from '../../src/state/store';
import { App } from '../../src/ui/App';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;
beforeEach(async () => {
  db = await openAppDb(`onb-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
});
afterEach(cleanup);

const setField = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });

describe('onboarding', () => {
  test('shows defaults and derived monthly target', () => {
    render(<App />);
    expect((screen.getByLabelText('仕送りの金額') as HTMLInputElement).value).toBe('80000');
    expect((screen.getByLabelText('間隔（ヶ月）') as HTMLInputElement).value).toBe('2');
    expect(screen.getByText(/月の目安/).textContent).toContain('¥40,000');
    setField('仕送りの金額', '100000');
    setField('間隔（ヶ月）', '3');
    expect(screen.getByText(/月の目安/).textContent).toContain('¥33,333');
  });

  test('はじめる stays disabled until valid', () => {
    render(<App />);
    const btn = screen.getByRole('button', { name: 'はじめる' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    setField('いまの手元のお金の合計', '50000');
    expect(btn.disabled).toBe(true);
    setField('次に仕送りが入る日', '2026-12-25');
    expect(btn.disabled).toBe(false);
    setField('間隔（ヶ月）', '0');
    expect(btn.disabled).toBe(true);
    setField('間隔（ヶ月）', '2');
    setField('仕送りの金額', '');
    expect(btn.disabled).toBe(true);
  });

  test('次に仕送りが入る日 must be after today (R25)', () => {
    render(<App />);
    const btn = screen.getByRole('button', { name: 'はじめる' }) as HTMLButtonElement;
    setField('いまの手元のお金の合計', '50000');
    const msg = '次の仕送りの日は明日以降の日付を選んでください';
    expect((screen.getByLabelText('次に仕送りが入る日') as HTMLInputElement).min).toBe('2026-12-11');
    for (const d of ['2026-12-10', '2026-12-01']) {
      setField('次に仕送りが入る日', d);
      expect(btn.disabled).toBe(true);
      expect(screen.getByText(msg)).toBeTruthy();
    }
    setField('次に仕送りが入る日', '2026-12-11');
    expect(btn.disabled).toBe(false);
    expect(screen.queryByText(msg)).toBeNull();
  });

  test('submitting stores settings and shows home', async () => {
    render(<App />);
    setField('いまの手元のお金の合計', '50000');
    setField('次に仕送りが入る日', '2026-12-25');
    fireEvent.click(screen.getByRole('button', { name: 'はじめる' }));
    await waitFor(() => expect(screen.getByText('今月あと使える額')).toBeTruthy());
    expect(data.value.settings?.startBalance).toBe(50000);
    expect(data.value.settings?.startDate).toBe('2026-12-10');
    expect(screen.getAllByText('¥40,000').length).toBeGreaterThan(0);
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['ホーム', '今月', '計画', '見通し', '設定']);
  });

  test('save failure shows an error and keeps the input', async () => {
    render(<App />);
    setField('いまの手元のお金の合計', '50000');
    setField('次に仕送りが入る日', '2026-12-25');
    db.close();
    fireEvent.click(screen.getByRole('button', { name: 'はじめる' }));
    expect((await screen.findByRole('alert')).textContent).toBe('保存できませんでした。もう一度お試しください');
    expect((screen.getByLabelText('いまの手元のお金の合計') as HTMLInputElement).value).toBe('50000');
    expect(data.value.settings).toBeNull();
  });
});
