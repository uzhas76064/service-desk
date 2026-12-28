import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Portal } from './Portal.js';

let calls: Map<string, number>;
beforeEach(() => {
  vi.useFakeTimers();
  calls = new Map();
  window.history.replaceState({}, '', '/portal/requests');
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    calls.set(path, (calls.get(path) ?? 0) + 1);
    const profile = { organization: 'Синтетический клиент', inn: '0000000000',
      address: '', contact: 'Тест', phone: '', equipment: [] };
    const body = path.endsWith('/profile') ? profile : [];
    return Response.json(body);
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('не перезапрашивает уведомления при открытии панели и списка при переходе', async () => {
  const view = render(<Portal />);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(screen.getByText('Синтетический клиент', { selector: '.who' })).toBeInTheDocument();
  expect(calls.get('/api/portal/requests')).toBe(1);
  expect(calls.get('/api/portal/notifications')).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Уведомления' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(screen.getByText('Уведомлений нет.')).toBeInTheDocument();
  expect(calls.get('/api/portal/notifications')).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть уведомления' }));
  fireEvent.click(screen.getByRole('button', { name: 'Профиль' }));
  fireEvent.click(screen.getByRole('button', { name: 'Мои заявки' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(calls.get('/api/portal/requests')).toBe(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(calls.get('/api/portal/requests')).toBe(2);
  expect(calls.get('/api/portal/notifications')).toBe(2);
  view.unmount();
});
