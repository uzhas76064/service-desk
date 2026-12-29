import { act, fireEvent, render, screen } from '@testing-library/react';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './auth.js';
import { OrderNotifications } from './components/OrderNotifications.js';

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
