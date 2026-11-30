import { endOfMonthDate, monthsBetween, ymOf } from './month';
import type { IncomeSettings, Settings, Txn, YM } from './types';

const net = (txns: Txn[]): number =>
  txns.reduce((s, t) => s + (t.kind === 'income' ? t.amount : -t.amount), 0);

/** Start balance plus every txn dated from the start date through the end of `month`. */
export function balanceAtEndOf(settings: Settings, txns: Txn[], month: YM): number {
  const end = endOfMonthDate(month);
  return settings.startBalance + net(txns.filter(t => t.date >= settings.startDate && t.date <= end));
}

export function currentBalance(settings: Settings, txns: Txn[]): number {
  return settings.startBalance + net(txns.filter(t => t.date >= settings.startDate));
}

export function allowanceReceived(txns: Txn[], month: YM): boolean {
  return txns.some(t => t.kind === 'income' && t.source === 'allowance' && ymOf(t.date) === month);
}

export function isAllowanceMonth(income: IncomeSettings, month: YM): boolean {
  const d = monthsBetween(ymOf(income.nextDate), month);
  return income.intervalMonths > 0 && d >= 0 && d % income.intervalMonths === 0;
}
