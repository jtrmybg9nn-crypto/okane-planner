import 'fake-indexeddb/auto';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/preact';
import { boot } from '../../src/boot';
import { openAppDb } from '../../src/db/db';
import { today } from '../../src/state/store';

afterEach(cleanup);

test('boot failure shows a message and a reload button', async () => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  await boot(root, () => Promise.reject(new Error('fail')));
  expect(screen.getByRole('alert').textContent).toBe('データを読み込めませんでした');
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  fireEvent.click(screen.getByRole('button', { name: '再読み込み' }));
  expect(reload).toHaveBeenCalled();
  vi.unstubAllGlobals();
});

test('the date is re-checked every 60 seconds while the app stays open (M8)', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-12-10T23:59:30+09:00'));
  const root = document.createElement('div');
  document.body.appendChild(root);
  await boot(root, () => openAppDb('boot-test-midnight'));
  today.value = '2026-12-10';
  vi.setSystemTime(new Date('2026-12-11T00:00:10+09:00'));
  expect(today.value).toBe('2026-12-10');
  vi.advanceTimersByTime(60_000);
  expect(today.value).toBe('2026-12-11');
  vi.useRealTimers();
});
