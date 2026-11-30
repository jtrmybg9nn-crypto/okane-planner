import { BasicSettings } from './BasicSettings';
import { CategorySettings } from './CategorySettings';
import { BackupSettings } from './BackupSettings';

export function SettingsScreen() {
  return (
    <section class="screen">
      <h1 class="screen-title">設定</h1>
      <BasicSettings />
      <CategorySettings />
      <BackupSettings />
    </section>
  );
}
