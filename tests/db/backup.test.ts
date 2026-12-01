import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { openAppDb, loadAll, putItem } from '../../src/db/db';
import { exportBackup, parseBackup, readBackupInfo, backupFileName, restoreFromText, BackupError } from '../../src/db/backup';
import type { AppData, Txn } from '../../src/domain/types';

const NOT_BACKUP = 'このファイルは okane-planner のバックアップではありません';
const sampleTxn: Txn = { id: 't1', date: '2026-12-01', kind: 'expense', amount: 500, categoryId: 'c1', method: 'cash', source: 'manual' };
const data: AppData = {
  settings: { startBalance: 1, startDate: '2026-12-01', monthlyTarget: 40000, income: { amount: 80000, intervalMonths: 2, nextDate: '2027-01-10' }, forecastYears: 2 },
  goal: { month: '2027-12', targetBalance: 5 },
  categories: [{ id: 'c1', name: '食費', order: 0 }], txns: [sampleTxn], plannedExpenses: [], monthPlans: [], adjustments: [], reviews: [],
};
const valid = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ app: 'okane-planner', version: 1, data: { ...data, ...over } });

describe('backup', () => {
  test('export → parse で元に戻る', () => {
    const text = exportBackup(data, new Date('2026-12-01T00:00:00Z'));
    expect(JSON.parse(text)).toMatchObject({ app: 'okane-planner', version: 1, exportedAt: '2026-12-01T00:00:00.000Z' });
    expect(parseBackup(text)).toEqual(data);
  });

  test('settings/goal が null でも通る', () => {
    expect(parseBackup(valid({ settings: null, goal: null })).settings).toBeNull();
  });

  test('JSON でない', () => {
    expect(() => parseBackup('not json')).toThrow(NOT_BACKUP);
  });

  test('app が違う → BackupError', () => {
    expect(() => parseBackup(JSON.stringify({ app: 'other', version: 1, data: {} }))).toThrow(BackupError);
    try { parseBackup('x'); } catch (e) { expect((e as Error).name).toBe('BackupError'); }
  });

  test('data がない／配列がない／配列でない／settings が不正', () => {
    expect(() => parseBackup(JSON.stringify({ app: 'okane-planner', version: 1 }))).toThrow(NOT_BACKUP);
    expect(() => parseBackup(JSON.stringify({ app: 'okane-planner', version: 1, data: {} }))).toThrow(NOT_BACKUP);
    expect(() => parseBackup(valid({ txns: 'x' }))).toThrow(NOT_BACKUP);
    expect(() => parseBackup(valid({ reviews: undefined }))).toThrow(NOT_BACKUP);
    expect(() => parseBackup(valid({ settings: 5 }))).toThrow(NOT_BACKUP);
    expect(() => parseBackup(valid({ goal: 'x' }))).toThrow(NOT_BACKUP);
    expect(() => parseBackup('null')).toThrow(NOT_BACKUP);
  });

  test('version が 1 でない', () => {
    expect(() => parseBackup(JSON.stringify({ app: 'okane-planner', version: 2, data: {} }))).toThrow('このバックアップの形式には対応していません');
  });

  test('backupFileName はローカル日付（JST 00:30）', () => {
    expect(backupFileName(new Date(2026, 11, 1, 0, 30))).toBe('okane-planner-backup-2026-12-01.json');
  });

  test('restoreFromText は読み込んだデータで置き換える', async () => {
    const db = await openAppDb('restore-ok');
    await putItem(db, 'txns', { ...sampleTxn, id: 'old' });
    const got = await restoreFromText(db, exportBackup(data, new Date()));
    expect(got).toEqual(data);
    expect(await loadAll(db)).toEqual(data);
  });

  test('壊れたファイルでは既存データが消えない', async () => {
    const db = await openAppDb('t3');
    await putItem(db, 'txns', sampleTxn);
    await expect(restoreFromText(db, '{"app":"okane-planner","version":1}')).rejects.toThrow();
    expect((await loadAll(db)).txns).toHaveLength(1);
  });
});

describe('readBackupInfo (M6)', () => {
  test('exportedAt and the number of records', () => {
    const text = exportBackup(data, new Date('2026-12-10T05:05:00Z'));
    expect(readBackupInfo(text)).toEqual({ exportedAt: '2026-12-10T05:05:00.000Z', txnCount: 1 });
  });
  test('a file without exportedAt gives an empty string', () => {
    expect(readBackupInfo(valid())).toEqual({ exportedAt: '', txnCount: 1 });
  });
  test('throws BackupError like parseBackup', () => {
    expect(() => readBackupInfo('not json')).toThrow(NOT_BACKUP);
    expect(() => readBackupInfo(JSON.stringify({ app: 'okane-planner', version: 2, data }))).toThrow(BackupError);
  });
});

describe('Txn.forMonth round trip (R34)', () => {
  const withMonth: AppData = { ...data, txns: [{ ...sampleTxn, plannedExpenseId: 'pe', forMonth: '2027-02' }] };
  test('export, parse and restore keep forMonth', async () => {
    expect(parseBackup(exportBackup(withMonth, new Date()))).toEqual(withMonth);
    const db = await openAppDb('restore-formonth');
    await restoreFromText(db, exportBackup(withMonth, new Date()));
    expect((await loadAll(db)).txns[0].forMonth).toBe('2027-02');
  });
  test('an old backup without the field still restores', async () => {
    const db = await openAppDb('restore-no-formonth');
    await restoreFromText(db, exportBackup(data, new Date()));
    expect((await loadAll(db)).txns[0].forMonth).toBeUndefined();
  });
});
