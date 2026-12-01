import { describe, expect, test } from 'vitest';
import type { IncomeSettings, Review } from '../../src/domain/types';
import { countedPeriod, nextPeriod, pendingReviews, periodOf } from '../../src/domain/periods';

const income: IncomeSettings = { amount: 80000, intervalMonths: 2, nextDate: '2026-12-25' };
const rev = (start: string, end: string) => ({ period: { start, end } }) as Review;

describe('periodOf', () => {
  test('anchor month starts a period', () => {
    expect(periodOf(income, '2026-12')).toEqual({ start: '2026-12', end: '2027-01' });
    expect(periodOf(income, '2027-01')).toEqual({ start: '2026-12', end: '2027-01' });
    expect(periodOf(income, '2027-02')).toEqual({ start: '2027-02', end: '2027-03' });
  });
  test('months before the anchor use floor', () => {
    expect(periodOf(income, '2026-11')).toEqual({ start: '2026-10', end: '2026-11' });
    expect(periodOf(income, '2026-10')).toEqual({ start: '2026-10', end: '2026-11' });
  });
  test('interval 1 and 3', () => {
    expect(periodOf({ ...income, intervalMonths: 1 }, '2027-05')).toEqual({ start: '2027-05', end: '2027-05' });
    expect(periodOf({ ...income, intervalMonths: 3 }, '2026-10')).toEqual({ start: '2026-09', end: '2026-11' });
  });
});

describe('nextPeriod', () => {
  test('same length, starting after end', () => {
    expect(nextPeriod({ start: '2026-12', end: '2027-01' })).toEqual({ start: '2027-02', end: '2027-03' });
    expect(nextPeriod({ start: '2026-11', end: '2027-01' })).toEqual({ start: '2027-02', end: '2027-04' });
  });
});

describe('pendingReviews', () => {
  test('two finished periods, oldest first', () => {
    expect(pendingReviews(income, '2026-12-01', [], '2027-04-03'))
      .toEqual([{ start: '2026-12', end: '2027-01' }, { start: '2027-02', end: '2027-03' }]);
  });
  test('saved review removes its period', () => {
    expect(pendingReviews(income, '2026-12-01', [rev('2026-12', '2027-01')], '2027-04-03'))
      .toEqual([{ start: '2027-02', end: '2027-03' }]);
  });
  test('period still in progress is not pending', () => {
    expect(pendingReviews(income, '2026-12-01', [], '2027-01-31')).toEqual([]);
  });
  test('start before the anchor uses the period containing the start month', () => {
    expect(pendingReviews(income, '2026-11-10', [], '2026-12-05'))
      .toEqual([{ start: '2026-10', end: '2026-11' }]);
  });
  test('R4: a saved review overlapping without sharing start excludes the candidate', () => {
    // periods re-aligned: saved review covers 2026-11..2026-12, candidates are 2026-12..2027-01 and 2027-02..2027-03
    expect(pendingReviews(income, '2026-12-01', [rev('2026-11', '2026-12')], '2027-04-03'))
      .toEqual([{ start: '2027-02', end: '2027-03' }]);
  });
});

describe('countedPeriod', () => {
  test('clips the start to the start-date month', () => {
    expect(countedPeriod({ start: '2026-11', end: '2026-12' }, '2026-12-10')).toEqual({ start: '2026-12', end: '2026-12' });
  });
  test('leaves a period that starts on or after the start month alone', () => {
    expect(countedPeriod({ start: '2027-01', end: '2027-02' }, '2026-12-10')).toEqual({ start: '2027-01', end: '2027-02' });
    expect(countedPeriod({ start: '2026-12', end: '2027-01' }, '2026-12-10')).toEqual({ start: '2026-12', end: '2027-01' });
  });
});
