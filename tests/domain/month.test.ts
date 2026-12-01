import { describe, expect, test } from 'vitest';
import {
  addDays, addMonths, monthsBetween, monthRange, fiscalYearOf, fiscalMonths, todayLocal, endOfMonthDate, ymOf, addMonthsToDate, daysBetween,
} from '../../src/domain/month';

describe('month', () => {
  test('ymOf', () => expect(ymOf('2026-12-01')).toBe('2026-12'));
  test('addMonths', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });
  test('monthsBetween', () => expect(monthsBetween('2027-04', '2027-08')).toBe(4));
  test('monthRange', () => {
    expect(monthRange('2027-04', '2027-06')).toEqual(['2027-04', '2027-05', '2027-06']);
    expect(monthRange('2027-06', '2027-04')).toEqual([]);
  });
  test('fiscalYearOf', () => {
    expect(fiscalYearOf('2027-03')).toBe(2026);
    expect(fiscalYearOf('2027-04')).toBe(2027);
  });
  test('fiscalMonths', () => {
    expect(fiscalMonths(2026)[0]).toBe('2026-04');
    expect(fiscalMonths(2026)[11]).toBe('2027-03');
    expect(fiscalMonths(2026)).toHaveLength(12);
  });
  test('endOfMonthDate', () => {
    expect(endOfMonthDate('2028-02')).toBe('2028-02-29');
    expect(endOfMonthDate('2027-02')).toBe('2027-02-28');
  });
  test('todayLocal はローカル日付', () => {
    expect(todayLocal(new Date('2026-11-30T15:30:00Z'))).toBe('2026-12-01');
  });
  test('addMonthsToDate は月末に丸める', () => {
    expect(addMonthsToDate('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsToDate('2027-12-25', 2)).toBe('2028-02-25');
    expect(addMonthsToDate('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsToDate('2026-12-25', 0)).toBe('2026-12-25');
  });
});

describe('daysBetween', () => {
  test('same day is 0', () => expect(daysBetween('2026-12-10', '2026-12-10')).toBe(0));
  test('across a month end', () => expect(daysBetween('2026-01-30', '2026-02-02')).toBe(3));
  test('across a year end', () => expect(daysBetween('2026-12-25', '2027-01-05')).toBe(11));
  test('b before a is negative', () => expect(daysBetween('2026-12-10', '2026-12-01')).toBe(-9));
  test('is not affected by DST', () => expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31));
});

describe('addDays', () => {
  test('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-12-10', 1)).toBe('2026-12-11');
  });
});
