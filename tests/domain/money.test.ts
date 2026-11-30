import { describe, expect, test } from 'vitest';
import { ceilDiv, splitEvenly, formatYen } from '../../src/domain/money';

describe('money', () => {
  test('ceilDiv', () => expect(ceilDiv(10000, 3)).toBe(3334));
  test('splitEvenly', () => {
    expect(splitEvenly(3001, 2)).toEqual([1501, 1500]);
    expect(splitEvenly(-3001, 2)).toEqual([-1501, -1500]);
    expect(splitEvenly(0, 2)).toEqual([0, 0]);
  });
  test('formatYen', () => {
    expect(formatYen(12345)).toBe('¥12,345');
    expect(formatYen(-1200)).toBe('−¥1,200');
    expect(formatYen(0)).toBe('¥0');
  });
});
