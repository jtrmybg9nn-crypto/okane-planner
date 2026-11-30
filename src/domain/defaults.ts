import type { Category, ISODate, Settings } from './types';

export function newId(): string {
  return crypto.randomUUID();
}

export function defaultCategories(): Category[] {
  const names = ['食費', '日用品', '書籍', '衣服', '移動', '交流', '交際', 'その他', '使途不明'];
  return names.map((name, order) => {
    const c: Category = { id: newId(), name, order };
    if (name === 'その他') c.system = 'other';
    if (name === '使途不明') c.system = 'unknown';
    return c;
  });
}

export function defaultSettings(startBalance: number, startDate: ISODate, nextDate: ISODate): Settings {
  return {
    startBalance, startDate, monthlyTarget: 40000,
    income: { amount: 80000, intervalMonths: 2, nextDate },
    forecastYears: 2,
  };
}
