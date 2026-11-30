export const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '00', '⌫'] as const;
export type KeyName = (typeof KEYS)[number];
export const MAX_AMOUNT = 9_999_999;

/** Returns the new amount after a key press; presses that would exceed the max are ignored whole. */
export function applyKey(amount: number, key: KeyName): number {
  if (key === '⌫') return Math.floor(amount / 10);
  const next = key === '00' ? amount * 100 : amount * 10 + Number(key);
  return next > MAX_AMOUNT ? amount : next;
}

export function Keypad({ onKey }: { onKey: (k: KeyName) => void }) {
  return (
    <div class="keypad">
      {KEYS.map((k) => (
        <button key={k} type="button" class="key" onClick={() => onKey(k)}>{k}</button>
      ))}
    </div>
  );
}
