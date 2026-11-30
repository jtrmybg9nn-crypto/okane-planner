import { signal } from '@preact/signals';
import type { TabName } from './TabBar';

export type PlanView = '配分' | '予定出費' | '目標' | '振り返り';

export const tab = signal<TabName>('ホーム');
export const planView = signal<PlanView>('配分');

export function goTo(t: TabName, v?: PlanView): void {
  if (v) planView.value = v;
  tab.value = t;
}
