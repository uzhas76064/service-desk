import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { Layout } from './Layout.js';

vi.mock('./auth.js', () => ({ useAuth: () => ({ user: { id: 1, executor_id: null, full_name: 'Синтетический пользователь' }, logout: vi.fn() }) }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('сохраняет навигацию при ошибке загрузки раздела и позволяет открыть другой раздел', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  function Unavailable(): never { throw new Error('Synthetic chunk unavailable'); }
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/import']}>
    <Routes><Route element={<Layout />}>
      <Route path="import" element={<Unavailable />} />
      <Route path="naryads" element={<h2>Все наряды</h2>} />
    </Route></Routes>
  </MemoryRouter></QueryClientProvider>);
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось открыть раздел');
  expect(screen.getByRole('button', { name: 'Повторить загрузку' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Наряды' }));
  expect(screen.getByRole('heading', { name: 'Все наряды' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
