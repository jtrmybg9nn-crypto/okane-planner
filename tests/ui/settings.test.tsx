import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { openAppDb, loadAll } from '../../src/db/db';
import { exportBackup } from '../../src/db/backup';
import { addTxn, completeOnboarding, data, initStore, saveMonthPlan, today } from '../../src/state/store';
import { App } from '../../src/ui/App';
import { planView, tab } from '../../src/ui/nav';
import { resetDismissed } from '../../src/ui/home/banners';

let n = 0;
let db: Awaited<ReturnType<typeof openAppDb>>;

const cat = (name: string) => data.value.categories.find((c) => c.name === name)!;
const spend = (categoryId: string, amount: number) =>
  addTxn({ date: '2026-12-05', kind: 'expense', amount, categoryId, method: 'cash', source: 'manual' });
const readText = (f: Blob) => new Promise<string>((res) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.readAsText(f);
});
const sorted = () => [...data.value.categories].sort((a, b) => a.order - b.order).map((c) => c.name);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T14:05:00+09:00'));
  tab.value = '設定';
  planView.value = '配分';
  resetDismissed();
  db = await openAppDb(`settings-test-${n++}`);
  today.value = '2026-12-10';
  await initStore(db);
  await completeOnboarding({ startBalance: 50000, nextDate: '2026-12-25', amount: 80000, intervalMonths: 2 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'canShare');
  Reflect.deleteProperty(navigator, 'share');
});

const row = (name: string) => screen.getByText(name, { selector: '.cat-name' }).closest('li') as HTMLElement;
const openEdit = (name: string) => {
  fireEvent.click(within(row(name)).getByRole('button', { name: '編集' }));
  return screen.getByRole('dialog', { name: 'カテゴリを編集' });
};

describe('基本の設定', () => {
  test('今の設定が入っていて、変えて保存できる', async () => {
    render(<App />);
    expect((screen.getByLabelText('出発時の残高') as HTMLInputElement).value).toBe('50000');
    expect((screen.getByLabelText('仕送りの金額') as HTMLInputElement).value).toBe('80000');
    expect((screen.getByLabelText('月の目安') as HTMLInputElement).value).toBe('40000');
    fireEvent.input(screen.getByLabelText('月の目安'), { target: { value: '45000' } });
    fireEvent.input(screen.getByLabelText('間隔（ヶ月）'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('保存しました'));
    expect(data.value.settings).toMatchObject({
      monthlyTarget: 45000, income: { amount: 80000, intervalMonths: 3, nextDate: '2026-12-25' },
    });
    expect((await loadAll(db)).settings!.monthlyTarget).toBe(45000);
  });

  test('出発日が最初の記録より後だと保存できない', async () => {
    await addTxn({ date: '2026-12-03', kind: 'expense', amount: 100, categoryId: cat('食費').id, method: 'cash', source: 'manual' });
    render(<App />);
    fireEvent.input(screen.getByLabelText('出発日'), { target: { value: '2026-12-05' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(screen.getByRole('alert').textContent).toBe('出発日は最初の記録の日付（2026年12月3日）以前にしてください');
    expect(data.value.settings!.startDate).toBe('2026-12-10');
    fireEvent.input(screen.getByLabelText('出発日'), { target: { value: '2026-12-03' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(data.value.settings!.startDate).toBe('2026-12-03'));
  });

  test('正しくない値では保存できず、未来の出発日は理由が出る', async () => {
    render(<App />);
    const save = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
    fireEvent.input(screen.getByLabelText('仕送りの金額'), { target: { value: '0' } });
    expect(save.disabled).toBe(true);
    fireEvent.input(screen.getByLabelText('仕送りの金額'), { target: { value: '70000' } });
    expect(save.disabled).toBe(false);
    fireEvent.input(screen.getByLabelText('出発日'), { target: { value: '2027-01-01' } });
    fireEvent.click(save);
    expect(screen.getByRole('alert').textContent).toBe('出発日は今日までの日付を選んでください');
    expect(data.value.settings!.income.amount).toBe(80000);
  });
});

describe('カテゴリ', () => {
  test('使途不明とその他には削除ボタンがない', () => {
    render(<App />);
    for (const name of ['使途不明', 'その他']) {
      const dlg = openEdit(name);
      expect(within(dlg).queryByRole('button', { name: '削除' })).toBeNull();
      fireEvent.click(within(dlg).getByRole('button', { name: '閉じる' }));
    }
    const dlg = openEdit('書籍');
    expect(within(dlg).getByRole('button', { name: '削除' })).toBeTruthy();
  });

  test('記録のあるカテゴリを削除すると記録はその他に移る', async () => {
    const books = cat('書籍').id;
    await spend(books, 500);
    await spend(books, 700);
    await saveMonthPlan({ month: '2026-12', allocations: { [books]: 3000 } });
    render(<App />);
    const dlg = openEdit('書籍');
    fireEvent.click(within(dlg).getByRole('button', { name: '削除' }));
    expect(within(dlg).getByText('このカテゴリの記録 2件は「その他」に移ります')).toBeTruthy();
    expect(within(dlg).getByText('配分表のこのカテゴリの内訳は未配分に戻ります')).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: '削除する' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(data.value.categories.some((c) => c.id === books)).toBe(false);
    expect(data.value.txns.filter((t) => t.categoryId === cat('その他').id)).toHaveLength(2);
    expect(data.value.monthPlans[0].allocations).toEqual({});
  });

  test('記録のないカテゴリは移す案内なしで消え、やめるで戻れる', async () => {
    render(<App />);
    const dlg = openEdit('衣服');
    fireEvent.click(within(dlg).getByRole('button', { name: '削除' }));
    expect(within(dlg).queryByText(/その他」に移ります/)).toBeNull();
    fireEvent.click(within(dlg).getByRole('button', { name: 'やめる' }));
    expect(within(dlg).getByRole('button', { name: '保存' })).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: '削除' }));
    fireEvent.click(within(dlg).getByRole('button', { name: '削除する' }));
    await waitFor(() => expect(data.value.categories.some((c) => c.name === '衣服')).toBe(false));
  });

  test('追加できる', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'カテゴリを追加' }));
    const dlg = screen.getByRole('dialog', { name: 'カテゴリを追加' });
    fireEvent.input(within(dlg).getByLabelText('名前'), { target: { value: '趣味' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const added = cat('趣味');
    expect(added.order).toBeGreaterThan(cat('使途不明').order);
    expect((await loadAll(db)).categories.some((c) => c.name === '趣味')).toBe(true);
  });

  test('名前を変えられる。同じ名前は断る', async () => {
    render(<App />);
    let dlg = openEdit('衣服');
    fireEvent.input(within(dlg).getByLabelText('名前'), { target: { value: '食費' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '保存' }));
    expect(within(dlg).getByRole('alert').textContent).toBe('同じ名前のカテゴリがあります');
    expect(cat('衣服')).toBeTruthy();
    fireEvent.input(within(dlg).getByLabelText('名前'), { target: { value: ' 服 ' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(cat('服').name).toBe('服');
    dlg = openEdit('服');
    expect((within(dlg).getByLabelText('名前') as HTMLInputElement).value).toBe('服');
  });

  test('上下で並べ替えると順番が保存され、ホームのボタンも従う', async () => {
    render(<App />);
    fireEvent.click(within(row('日用品')).getByRole('button', { name: '上へ' }));
    await waitFor(() => expect(sorted().slice(0, 2)).toEqual(['日用品', '食費']));
    expect((await loadAll(db)).categories.find((c) => c.name === '日用品')!.order).toBe(0);
    fireEvent.click(within(row('食費')).getByRole('button', { name: '下へ' }));
    await waitFor(() => expect(sorted().slice(1, 3)).toEqual(['書籍', '食費']));
    expect(within(row('日用品')).queryByRole('button', { name: '上へ' })).toBeNull();
    expect(within(row('使途不明')).queryByRole('button', { name: '下へ' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'ホーム' }));
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names.indexOf('日用品')).toBeLessThan(names.indexOf('書籍'));
    expect(names.indexOf('書籍')).toBeLessThan(names.indexOf('食費'));
  });
});

describe('バックアップ', () => {
  const lastAt = () => data.value.settings!.lastBackupAt;

  test('前回の書き出しがなければそう表示する', () => {
    render(<App />);
    expect(screen.getByText('まだ書き出していません')).toBeTruthy();
  });

  test('共有できるなら共有シートで書き出し、lastBackupAt を更新する', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    Object.assign(navigator, { share, canShare });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('書き出しました'));
    const file = share.mock.calls[0][0].files[0] as File;
    expect(file.name).toBe('okane-planner-backup-2026-12-10.json');
    expect(JSON.parse(await readText(file)).app).toBe('okane-planner');
    expect(lastAt()).toBe(new Date('2026-12-10T14:05:00+09:00').toISOString());
    expect(screen.getByText('前回の書き出し：2026年12月10日 14:05')).toBeTruthy();
  });

  test('共有できないときはファイルとしてダウンロードする', async () => {
    const create = vi.fn().mockReturnValue('blob:x');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
    await waitFor(() => expect(lastAt()).toBeTruthy());
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:x'));
    expect(screen.getByText('書き出しました')).toBeTruthy();
    click.mockRestore();
  });

  test('共有をやめたら記録せず、メッセージも出さない', async () => {
    Object.assign(navigator, {
      canShare: () => true,
      share: vi.fn().mockRejectedValue(new DOMException('cancel', 'AbortError')),
    });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
    await waitFor(() => expect((navigator.share as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1));
    await Promise.resolve();
    expect(lastAt()).toBeUndefined();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('ほかの失敗は「書き出せませんでした」', async () => {
    Object.assign(navigator, { canShare: () => true, share: vi.fn().mockRejectedValue(new Error('boom')) });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('書き出せませんでした'));
    expect(lastAt()).toBeUndefined();
  });
});

describe('復元', () => {
  const choose = (text: string, name = 'b.json') => {
    const input = screen.getByTestId('restore-input') as HTMLInputElement;
    const file = new File([text], name, { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) });
    fireEvent.change(input, { target: { files: [file] } });
  };

  test('別のアプリのファイルは選んだ時点でエラーが出て（確認は出ない）、データは変わらない', async () => {
    const before = data.value;
    render(<App />);
    choose(JSON.stringify({ app: 'other', version: 1 }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('このファイルは okane-planner のバックアップではありません'));
    expect(screen.queryByText('今のデータはすべてバックアップの内容に置きかわります')).toBeNull();
    expect(screen.queryByRole('button', { name: '置きかえる' })).toBeNull();
    expect(data.value).toBe(before);
    expect((await loadAll(db)).categories).toHaveLength(9);
  });

  test('確認にバックアップの書き出し日時と記録の件数が出る', async () => {
    await spend(cat('食費').id, 100);
    await spend(cat('食費').id, 200);
    render(<App />);
    choose(exportBackup(data.value, new Date('2026-12-10T14:05:00+09:00')));
    await screen.findByText('今のデータはすべてバックアップの内容に置きかわります');
    expect(screen.getByText('2026年12月10日 14:05 に書き出したバックアップです（記録 2件）')).toBeTruthy();
  });

  test('置きかえるとバックアップの内容になる', async () => {
    const snapshot = JSON.parse(exportBackup(data.value, new Date()));
    snapshot.data.settings.startBalance = 123456;
    render(<App />);
    choose(JSON.stringify(snapshot));
    await screen.findByText('今のデータはすべてバックアップの内容に置きかわります');
    fireEvent.click(screen.getByRole('button', { name: '置きかえる' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('復元しました'));
    expect(data.value.settings!.startBalance).toBe(123456);
    expect((await loadAll(db)).settings!.startBalance).toBe(123456);
  });

  test('復元すると基本の設定の入力欄も復元後の値になり、保存しても古い値で上書きしない', async () => {
    const snapshot = JSON.parse(exportBackup(data.value, new Date()));
    snapshot.data.settings.startBalance = 123456;
    snapshot.data.settings.income.amount = 90000;
    render(<App />);
    choose(JSON.stringify(snapshot));
    await screen.findByText('今のデータはすべてバックアップの内容に置きかわります');
    fireEvent.click(screen.getByRole('button', { name: '置きかえる' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('復元しました'));
    expect((screen.getByLabelText('出発時の残高') as HTMLInputElement).value).toBe('123456');
    expect((screen.getByLabelText('仕送りの金額') as HTMLInputElement).value).toBe('90000');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getAllByRole('status').map((e) => e.textContent)).toContain('保存しました'));
    expect(data.value.settings).toMatchObject({ startBalance: 123456, income: { amount: 90000 } });
    expect((await loadAll(db)).settings).toMatchObject({ startBalance: 123456, income: { amount: 90000 } });
  });

  test('やめるとファイルを捨てて何も変えない', async () => {
    const before = data.value;
    render(<App />);
    choose(exportBackup(data.value, new Date()));
    await screen.findByText('今のデータはすべてバックアップの内容に置きかわります');
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(screen.queryByText('今のデータはすべてバックアップの内容に置きかわります')).toBeNull();
    expect(data.value).toBe(before);
  });
});
