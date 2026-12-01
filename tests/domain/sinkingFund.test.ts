import { describe, expect, test } from 'vitest';
import type { ISODate, PlannedExpense, YM } from '../../src/domain/types';
import {
  contributionFor, createFund, dueMonths, freeAmount, rescheduleFund, sinkingTotal, targetFor,
} from '../../src/domain/sinkingFund';
import { defaultCategories, defaultSettings, newId } from '../../src/domain/defaults';

const once = (amount: number, due: ISODate, reg: YM): PlannedExpense => ({
  id: 'x', name: '合宿', amount,
  schedule: { type: 'once', dueDate: due },
  fund: createFund(amount, { type: 'once', dueDate: due }, reg),
});
const mkPass = (): PlannedExpense => {
  const schedule = { type: 'recurring' as const, intervalMonths: 6, firstDueDate: '2027-04-01' };
  return { id: 'p', name: '定期券', amount: 30000, schedule, fund: createFund(30000, schedule, '2026-12') };
};

describe('createFund / contributionFor (once)', () => {
  const pe = once(50000, '2027-08-20', '2027-04');
  test('segment bounds', () => {
    expect(contributionFor(pe, '2027-03')).toBe(0);
    expect(contributionFor(pe, '2027-04')).toBe(10000);
    expect(contributionFor(pe, '2027-08')).toBe(10000);
    expect(contributionFor(pe, '2027-09')).toBe(0);
  });
  test('rounds up', () => expect(contributionFor(once(10000, '2027-06-01', '2027-04'), '2027-05')).toBe(3334));
  test('due before registration gives no segment', () => {
    expect(createFund(10000, { type: 'once', dueDate: '2027-03-01' }, '2027-04')).toEqual([]);
  });
});

describe('recurring', () => {
  const pass = mkPass();
  test('open-ended contribution', () => {
    expect(pass.fund).toEqual([{ from: '2026-12', monthly: 5000 }]);
    expect(contributionFor(pass, '2030-01')).toBe(5000);
  });
  test('dueMonths', () => {
    expect(dueMonths(pass, '2027-01', '2028-04')).toEqual(['2027-04', '2027-10', '2028-04']);
    expect(dueMonths(pass, '2027-05', '2027-09')).toEqual([]);
  });
  test('dueMonths once', () => {
    const pe = once(50000, '2027-08-20', '2027-04');
    expect(dueMonths(pe, '2027-01', '2027-12')).toEqual(['2027-08']);
    expect(dueMonths(pe, '2027-09', '2027-12')).toEqual([]);
  });
});

describe('rescheduleFund', () => {
  const pe = once(50000, '2027-08-20', '2027-04');
  test('mid-way amount change re-divides the remainder', () => {
    const edited = { ...pe, amount: 60000, fund: rescheduleFund(pe, { amount: 60000, schedule: pe.schedule }, '2027-06') };
    expect(contributionFor(edited, '2027-05')).toBe(10000);
    expect(contributionFor(edited, '2027-06')).toBe(13334);
  });
  test('edit in registration month replaces segments', () => {
    expect(rescheduleFund(pe, { amount: 40000, schedule: pe.schedule }, '2027-04'))
      .toEqual([{ from: '2027-04', to: '2027-08', monthly: 8000 }]);
  });
  test('due moved before edit month stops saving', () => {
    const moved = rescheduleFund(pe, { amount: 50000, schedule: { type: 'once', dueDate: '2027-05-10' } }, '2027-06');
    expect(moved.every(s => s.to! < '2027-06')).toBe(true);
  });
  test('recurring: new open-ended segment from edit month', () => {
    const pass = mkPass();
    const f = rescheduleFund(pass, { amount: 60000, schedule: pass.schedule }, '2027-02');
    expect(f).toEqual([{ from: '2026-12', to: '2027-01', monthly: 5000 }, { from: '2027-02', monthly: 10000 }]);
  });
});

describe('sinkingTotal / freeAmount', () => {
  test('free amount', () => {
    expect(freeAmount(defaultSettings(0, '2026-12-01', '2026-12-25'), [mkPass()], '2027-01')).toBe(35000);
  });
  test('sinkingTotal sums', () => {
    expect(sinkingTotal([mkPass(), once(50000, '2027-08-20', '2027-04')], '2027-05')).toBe(15000);
  });
});

describe('defaults', () => {
  test('categories', () => {
    const cs = defaultCategories();
    expect(cs.map(c => c.name)).toEqual(['食費', '日用品', '書籍', '衣服', '移動', '交流', '交際', 'その他', '使途不明']);
    expect(cs.map(c => c.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(cs.find(c => c.name === 'その他')!.system).toBe('other');
    expect(cs.find(c => c.name === '使途不明')!.system).toBe('unknown');
    expect(new Set(cs.map(c => c.id)).size).toBe(9);
  });
  test('settings', () => {
    expect(defaultSettings(1000, '2026-12-01', '2026-12-25')).toEqual({
      startBalance: 1000, startDate: '2026-12-01', monthlyTarget: 40000,
      income: { amount: 80000, intervalMonths: 2, nextDate: '2026-12-25' }, forecastYears: 2,
    });
  });
  test('newId unique', () => expect(newId()).not.toBe(newId()));
});

describe('targetFor / dated target (R23)', () => {
  const base = defaultSettings(0, '2026-12-01', '2026-12-25'); // monthlyTarget 40,000
  test('no or empty history uses monthlyTarget', () => {
    expect(targetFor(base, '2027-05')).toBe(40000);
    expect(targetFor({ ...base, targetHistory: [] }, '2027-05')).toBe(40000);
  });
  test('last entry with from <= month; first entry for earlier months', () => {
    const s = { ...base, monthlyTarget: 30000, targetHistory: [{ from: '2026-12', amount: 40000 }, { from: '2027-02', amount: 30000 }] };
    expect(targetFor(s, '2026-10')).toBe(40000);
    expect(targetFor(s, '2026-12')).toBe(40000);
    expect(targetFor(s, '2027-01')).toBe(40000);
    expect(targetFor(s, '2027-02')).toBe(30000);
    expect(targetFor(s, '2030-01')).toBe(30000);
  });
  test('freeAmount follows the target of that month', () => {
    const s = { ...base, monthlyTarget: 30000, targetHistory: [{ from: '2026-12', amount: 40000 }, { from: '2027-02', amount: 30000 }] };
    expect(freeAmount(s, [], '2027-01')).toBe(40000);
    expect(freeAmount(s, [], '2027-02')).toBe(30000);
  });
});

describe('dueMonths with archivedFrom (R23)', () => {
  test('months from archivedFrom on are not due', () => {
    const pe = { ...mkPass(), archivedFrom: '2027-10' };
    expect(dueMonths(pe, '2027-01', '2028-04')).toEqual(['2027-04']);
    expect(dueMonths({ ...once(50000, '2027-08-20', '2027-04'), archivedFrom: '2027-08' }, '2027-01', '2027-12')).toEqual([]);
    expect(dueMonths({ ...once(50000, '2027-08-20', '2027-04'), archivedFrom: '2027-09' }, '2027-01', '2027-12')).toEqual(['2027-08']);
  });
});
