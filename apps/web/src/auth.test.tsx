import { act, fireEvent, render, screen } from '@testing-library/react';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './auth.js';
import { OrderNotifications } from './components/OrderNotifications.js';
import { StaffThread } from './portal/StaffThread.js';
import { emptyDraft, type PortalDetail } from '@service-desk/shared';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

it('после истечения сессии прекращает polling и очищает данные; неверный пароль не завершает сессию', async () => {
  vi.useFakeTimers();
  let expired = false, notificationCalls = 0;
  const user = { id: 2, login: 'synthetic', full_name: 'Синтетический исполнитель', role: 'manager', executor_id: 3 };
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path.endsWith('/auth/me')) return Response.json(user);
    if (path.endsWith('/auth/login')) return Response.json({ error: 'Неверный пароль' }, { status: 401 });
    notificationCalls++;
    return expired ? Response.json({ error: 'Сессия истекла' }, { status: 401 }) : Response.json({ items: [], unread: 0 });
  }));
  function Screen() {
    const { user, login } = useAuth();
    if (!user) return <p>Войдите</p>;
    return <>
      <OrderNotifications userId={user.id} />
      <button onClick={() => { void login('synthetic', 'invalid').catch(() => {}); }}>Проверить вход</button>
    </>;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
  const view = render(<QueryClientProvider client={client}><MemoryRouter><AuthProvider><Screen /></AuthProvider></MemoryRouter></QueryClientProvider>);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(notificationCalls).toBe(1);
  act(() => focusManager.setFocused(false));
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(notificationCalls).toBe(1);
  act(() => focusManager.setFocused(true));
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(notificationCalls).toBe(2);
  client.setQueryData(['naryad', '99'], { title: 'Синтетические данные' });
  fireEvent.click(screen.getByRole('button', { name: 'Проверить вход' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(screen.getByRole('button', { name: 'Уведомления' })).toBeInTheDocument();
  expired = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
  expect(screen.getByText('Войдите')).toBeInTheDocument();
  const stoppedAt = notificationCalls;
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(notificationCalls).toBe(stoppedAt);
  expect(client.getQueryData(['naryad', '99'])).toBeUndefined();
  view.unmount();
});

it('останавливает polling переписки менеджера после истечения сессии', async () => {
  vi.useFakeTimers();
  let expired = false, calls = 0;
  const detail: PortalDetail = {
    id: 'synthetic', number: 'TEST', status: 'working', type: 'Тест', problem: 'Синтетический',
    priority: 'normal', created: '2026-01-01T00:00:00Z', updated: '2026-01-01T00:00:00Z',
    deadline: null, unread: false, equipment: null, engineer: null, version: 1,
    draft: emptyDraft, profile: { organization: 'Тест', inn: '0000000000', contact: 'Тест', phone: '', address: '', equipment: [] },
    files: [], entries: [], completed: null, result: null, deliveryHelp: false,
  };
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path.endsWith('/auth/me')) return Response.json({ id: 1, login: 'synthetic', full_name: 'Менеджер', role: 'admin', executor_id: null });
    calls++;
    return expired ? Response.json({ error: 'Сессия истекла' }, { status: 401 }) : Response.json(detail);
  }));
  function Screen() { return useAuth().user ? <StaffThread ticket={99} /> : <p>Войдите</p>; }
  const client = new QueryClient();
  const view = render(<QueryClientProvider client={client}><MemoryRouter><AuthProvider><Screen /></AuthProvider></MemoryRouter></QueryClientProvider>);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(calls).toBe(1);
  expired = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(screen.getByText('Войдите')).toBeInTheDocument();
  const stoppedAt = calls;
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(calls).toBe(stoppedAt);
  view.unmount();
});
