import type { ISODate, Txn } from './types';

export interface ReconcileArgs {
  recorded: number;
  actual: { cash: number; bank: number; paypay: number };
  unknownCategoryId: string;
  today: ISODate;
}

export interface ReconcileResult {
  txn: Omit<Txn, 'id'> | null;
  message: string;
}

/**
 * 残高合わせ（設計書 7.8）。実際の合計と記録の差を「使途不明」の日常支出として記録する。
 * 不足（実際が記録より少ない）は正の支出、余剰は負の支出になる。
 */
export function reconcile(args: ReconcileArgs): ReconcileResult {
  const { recorded, actual, unknownCategoryId, today } = args;
  const actualTotal = actual.cash + actual.bank + actual.paypay;
  const difference = actualTotal - recorded;

  if (difference === 0) {
    return { txn: null, message: '記録と実際の残高は一致しています' };
  }

  const txn: Omit<Txn, 'id'> = {
    date: today,
    kind: 'expense',
    amount: recorded - actualTotal,
    categoryId: unknownCategoryId,
    method: 'cash',
    source: 'reconcile',
  };

  const sign = difference < 0 ? '−' : '+';
  const digits = Math.abs(difference).toLocaleString('en-US');
  return {
    txn,
    message: `記録との差 ${sign}${digits}円を使途不明として記録しました`,
  };
}
