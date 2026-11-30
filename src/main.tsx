import { render } from 'preact';
import { openAppDb } from './db/db';
import { initStore, today } from './state/store';
import { todayLocal } from './domain/month';
import { App } from './ui/App';
import './ui/styles.css';

async function start() {
  const db = await openAppDb();
  await initStore(db);
  try {
    void navigator.storage?.persist?.()?.catch?.(() => undefined);
  } catch {
    // best effort only
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') today.value = todayLocal();
  });
  render(<App />, document.getElementById('app')!);
}

void start();
