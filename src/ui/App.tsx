import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { data } from '../state/store';
import { TabBar, type TabName } from './TabBar';
import { HomeScreen } from './home/HomeScreen';
import { MonthScreen } from './month/MonthScreen';
import { PlanScreen } from './plan/PlanScreen';
import { Onboarding } from './onboarding/Onboarding';

function Placeholder({ name }: { name: string }) {
  return (
    <section class="screen">
      <h1 class="screen-title">{name}</h1>
      <p class="muted">準備中</p>
    </section>
  );
}

// Tab -> screen mapping. Later tasks replace the placeholders here.
const SCREENS: Record<TabName, () => ComponentChildren> = {
  ホーム: () => <HomeScreen />,
  今月: () => <MonthScreen />,
  計画: () => <PlanScreen />,
  見通し: () => <Placeholder name="見通し" />,
  設定: () => <Placeholder name="設定" />,
};

export function App() {
  const [tab, setTab] = useState<TabName>('ホーム');
  if (!data.value.settings) return <Onboarding />;
  return (
    <div class="app">
      <main class="app-main">{SCREENS[tab]()}</main>
      <TabBar active={tab} onSelect={setTab} />
    </div>
  );
}
