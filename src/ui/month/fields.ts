export const DATE_ERROR = '日付は出発日から今日までの範囲で選んでください';
export const SAVE_ERROR = '保存できませんでした。もう一度お試しください';

/** Parse a whole-yen amount typed into a text field; null when not a plain non-negative integer. */
export function parseAmount(text: string): number | null {
  const s = text.trim();
  if (!/^\d{1,9}$/.test(s)) return null;
  return Number(s);
}

export const dateInRange = (d: string, start: string, end: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= start && d <= end;
