import { signal } from '@preact/signals';
import { allowanceWindowOpen } from '../../domain/balance';
import { daysBetween, todayLocal } from '../../domain/month';
import { pendingReviews } from '../../domain/periods';
import type { AppData, ISODate, Period } from '../../domain/types';

export type HomeBanner =
  | { kind: 'review'; period: Period }
  | { kind: 'allowance'; amount: number }
  | { kind: 'backup' };

/** Banners the user closed in this session (not persisted). */
export const dismissed = signal<ReadonlySet<string>>(new Set());
export const dismiss = (key: string): void => { dismissed.value = new Set([...dismissed.value, key]); };
export const resetDismissed = (): void => { dismissed.value = new Set(); };

/** Notices for the home screen, in display order; only those that apply. */
export function homeBanners(data: AppData, today: ISODate): HomeBanner[] {
  const s = data.settings;
  if (!s) return [];
  const out: HomeBanner[] = [];
  const [oldest] = pendingReviews(s.income, s.startDate, data.reviews, today);
  if (oldest) out.push({ kind: 'review', period: oldest });
  if (allowanceWindowOpen(s.income, today)) out.push({ kind: 'allowance', amount: s.income.amount });
  if (daysBetween(s.startDate, today) >= 30
    && (!s.lastBackupAt || daysBetween(todayLocal(new Date(s.lastBackupAt)), today) >= 30)) {
    out.push({ kind: 'backup' });
  }
  return out;
}
