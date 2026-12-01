import { render } from 'preact';
import { openAppDb, type AppDb } from './db/db';
import { initStore, today } from './state/store';
import { todayLocal } from './domain/month';
import { App } from './ui/App';

function BootError() {
  return (
    <div class="screen">
      <p class="error" role="alert">データを読み込めませんでした</p>
      <button type="button" class="btn primary" onClick={() => location.reload()}>再読み込み</button>
    </div>
  );
}

export async function boot(root: HTMLElement, open: () => Promise<AppDb> = openAppDb): Promise<void> {
  try {
    const db = await open();
    await initStore(db);
  } catch {
    render(<BootError />, root);
    return;
  }
  try {
    void navigator.storage?.persist?.()?.catch?.(() => undefined);
  } catch {
    // best effort only
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') today.value = todayLocal();
  });
  // The app can stay in the foreground across midnight: re-check the local date every minute.
  setInterval(() => {
    const t = todayLocal();
    if (t !== today.value) today.value = t;
  }, 60_000);
  render(<App />, root);
}
