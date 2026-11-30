import type { AppData } from '../domain/types';
import { todayLocal } from '../domain/month';
import { replaceAll, type AppDb } from './db';

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

const NOT_BACKUP = 'このファイルは okane-planner のバックアップではありません';
const UNSUPPORTED = 'このバックアップの形式には対応していません';
const ARRAYS = ['categories', 'txns', 'plannedExpenses', 'monthPlans', 'adjustments', 'reviews'] as const;

export function exportBackup(data: AppData, now: Date): string {
  return JSON.stringify({ app: 'okane-planner', version: 1, exportedAt: now.toISOString(), data });
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseBackup(text: string): AppData {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new BackupError(NOT_BACKUP); }
  if (!isObject(raw) || raw.app !== 'okane-planner') throw new BackupError(NOT_BACKUP);
  if (raw.version !== 1) throw new BackupError(UNSUPPORTED);
  const d = raw.data;
  if (!isObject(d)) throw new BackupError(NOT_BACKUP);
  for (const k of ARRAYS) if (!Array.isArray(d[k])) throw new BackupError(NOT_BACKUP);
  for (const k of ['settings', 'goal'] as const) {
    if (d[k] !== null && !isObject(d[k])) throw new BackupError(NOT_BACKUP);
  }
  return d as unknown as AppData;
}

export function backupFileName(now: Date): string {
  return `okane-planner-backup-${todayLocal(now)}.json`;
}

export async function restoreFromText(db: AppDb, text: string): Promise<AppData> {
  const data = parseBackup(text);
  await replaceAll(db, data);
  return data;
}
