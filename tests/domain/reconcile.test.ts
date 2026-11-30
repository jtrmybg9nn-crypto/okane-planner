import { describe, expect, test } from 'vitest';
import { reconcile } from '../../src/domain/reconcile';

const MINUS = '−';

describe('reconcile', () => {
  test('shortfall (actual below recorded) becomes a positive expense', () => {
    const r = reconcile({
      recorded: 49350,
      actual: { cash: 8150, bank: 40000, paypay: 0 },
      unknownCategoryId: 'unknown',
      today: '2026-12-20',
    });
    expect(r.txn).toEqual({
      date: '2026-12-20',
      kind: 'expense',
      amount: 1200,
      categoryId: 'unknown',
      method: 'cash',
      source: 'reconcile',
    });
    expect(r.message).toBe(`記録との差 ${MINUS}1,200円を使途不明として記録しました`);
  });

  test('surplus (actual above recorded) becomes a negative expense', () => {
    const r = reconcile({
      recorded: 49350,
      actual: { cash: 10550, bank: 40000, paypay: 0 },
      unknownCategoryId: 'unknown',
      today: '2026-12-20',
    });
    expect(r.txn?.amount).toBe(-1200);
    expect(r.txn?.source).toBe('reconcile');
    expect(r.message).toBe('記録との差 +1,200円を使途不明として記録しました');
  });

  test('sums cash, bank and paypay together', () => {
    const r = reconcile({
      recorded: 10000,
      actual: { cash: 1000, bank: 2000, paypay: 3000 },
      unknownCategoryId: 'unknown',
      today: '2026-12-20',
    });
    expect(r.txn?.amount).toBe(4000);
    expect(r.message).toBe(`記録との差 ${MINUS}4,000円を使途不明として記録しました`);
  });

  test('uses thousands separators for 4+ digit differences and U+2212 for minus', () => {
    const r = reconcile({
      recorded: 20000,
      actual: { cash: 7655, bank: 0, paypay: 0 },
      unknownCategoryId: 'unknown',
      today: '2026-12-20',
    });
    expect(r.txn?.amount).toBe(12345);
    expect(r.message).toBe(`記録との差 ${MINUS}12,345円を使途不明として記録しました`);
    expect(r.message.charCodeAt(6)).toBe(0x2212);
    expect(r.message).not.toContain('-');
    expect(r.message).not.toContain('¥');
  });

  test('zero difference gives no txn and the matched message', () => {
    const r = reconcile({
      recorded: 100,
      actual: { cash: 100, bank: 0, paypay: 0 },
      unknownCategoryId: 'unknown',
      today: '2026-12-20',
    });
    expect(r.txn).toBeNull();
    expect(r.message).toBe('記録と実際の残高は一致しています');
  });
});
