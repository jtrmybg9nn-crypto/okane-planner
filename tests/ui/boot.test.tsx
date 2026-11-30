import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/preact';
import { boot } from '../../src/boot';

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
