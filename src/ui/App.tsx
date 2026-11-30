import type { ComponentChildren } from 'preact';
import { data } from '../state/store';
import { TabBar, type TabName } from './TabBar';
import { HomeScreen } from './home/HomeScreen';
import { MonthScreen } from './month/MonthScreen';
import { ForecastScreen } from './forecast/ForecastScreen';
import { PlanScreen } from './plan/PlanScreen';
import { SettingsScreen } from './settings/SettingsScreen';
import { tab } from './nav';
import { Onboarding } from './onboarding/Onboarding';

// Tab -> screen mapping. 
const SCREENS: Record<TabName, () => ComponentChildren> = {
  ホーム: () => <HomeScreen />,
  今月: () => <MonthScreen />,
  計画: () => <PlanScreen />,
  見通し: () => <ForecastScreen />,
  設定: () => <SettingsScreen />,
};

export function App() {
  if (!data.value.settings) return <Onboarding />;
  return (
    <div class="app">
      <main class="app-main">{SCREENS[tab.value]()}</main>
      <TabBar active={tab.value} onSelect={(t) => { tab.value = t; }} />
    </div>
  );
}
