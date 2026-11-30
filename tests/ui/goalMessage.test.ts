import { describe, expect, test } from 'vitest';
import { goalMessage } from '../../src/ui/plan/goalMessage';

describe('goalMessage', () => {
  test('ahead', () => {
    expect(goalMessage({ status: 'ahead', surplus: 10000 })).toBe('このペースなら目標を ¥10,000 上回る見込み');
  });
  test('short', () => {
    expect(goalMessage({ status: 'short', shortfall: 10000, perMonth: 3334 }))
      .toBe('¥10,000 足りない見込み。毎月あと ¥3,334 減らせば届きます');
  });
  test('out of range', () => {
    expect(goalMessage({ status: 'out-of-range' })).toBe('目標の年月が過ぎています。新しい目標を設定してください');
  });
});
