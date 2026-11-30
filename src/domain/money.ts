export function ceilDiv(a: number, b: number): number {
  return Math.ceil(a / b);
}

/** Split into n parts; the remainder goes to the first element(s). */
export function splitEvenly(amount: number, n: number): number[] {
  const base = Math.trunc(amount / n);
  const rest = amount - base * n;
  const out = Array<number>(n).fill(base);
  out[0] += rest;
  return out;
}

export function formatYen(n: number): string {
  const s = Math.abs(n).toLocaleString('en-US');
  return n < 0 ? `−¥${s}` : `¥${s}`;
}
