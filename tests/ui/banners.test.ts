import { beforeEach, describe, expect, test } from 'vitest';
import { homeBanners, dismissed, resetDismissed } from '../../src/ui/home/banners';
import type { AppData, Review } from '../../src/domain/types';

const base = (over: Partial<AppData['settings'] & object> = {}, reviews: Review[] = []): AppData => ({
  settings: {
    startBalance: 0, startDate: '2026-12-01', monthlyTarget: 40000,
    income: { amount: 80000, intervalMonths: 2, nextDate: '2026-12-25' }, forecastYears: 2, ...over,
  },
  categories: [], txns: [], plannedExpenses: [], monthPlans: [], adjustments: [], reviews, goal: null,
});
const kinds = (d: AppData, t: string) => homeBanners(d, t).map((b) => b.kind);

beforeEach(() => resetDismissed());

describe('homeBanners', () => {
  test('none at the start', () => {
    expect(kinds(base(), '2026-12-10')).toEqual([]);
  });

  test('only the oldest pending review, in order review, allowance, backup', () => {
    const d = base({ income: { amount: 80000, intervalMonths: 2, nextDate: '2026-12-25' } });
    const b = homeBanners(d, '2027-06-10');
    expect(b.map((x) => x.kind)).toEqual(['review', 'allowance', 'backup']);
    expect(b[0]).toEqual({ kind: 'review', period: { start: '2026-12', end: '2027-01' } });
  });

  test('allowance boundary', () => {
    expect(kinds(base(), '2026-12-17')).toEqual([]); // 8 days before: closed (R25)
    expect(homeBanners(base(), '2026-12-18')).toEqual([{ kind: 'allowance', amount: 80000 }]); // 7 days before: open
    expect(homeBanners(base(), '2026-12-25')).toEqual([{ kind: 'allowance', amount: 80000 }]);
  });

  test('backup at 29 vs 30 days from startDate', () => {
    const d = base({ income: { amount: 1, intervalMonths: 2, nextDate: '2027-12-25' } });
    expect(kinds(d, '2026-12-30')).toEqual([]);
    expect(kinds(d, '2026-12-31')).toEqual(['backup']);
  });

  test('backup at 29 vs 30 days from lastBackupAt', () => {
    const d = base({ lastBackupAt: new Date(2026, 11, 20, 12).toISOString(), income: { amount: 1, intervalMonths: 2, nextDate: '2027-12-25' } });
    expect(kinds(d, '2027-01-18')).toEqual([]);
    expect(kinds(d, '2027-01-19')).toEqual(['backup']);
  });

  test('dismissed keys exist', () => {
    expect(dismissed.value.size).toBe(0);
  });
});
