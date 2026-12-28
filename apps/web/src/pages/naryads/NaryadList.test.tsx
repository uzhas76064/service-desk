import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../api.js';
import { useAuth } from '../../auth.js';
import { NaryadList } from './NaryadList.js';

vi.mock('../../auth.js', () => ({ useAuth: vi.fn() }));
vi.mock('../../api.js', () => ({
  api: {
    naryads: { list: vi.fn(), update: vi.fn() },
    executors: { list: vi.fn() },
    workTypes: { list: vi.fn() },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.naryads.list).mockResolvedValue({ data: [], total: 0, page: 1, per_page: 50 });
  vi.mocked(api.executors.list).mockResolvedValue([]);
  vi.mocked(api.workTypes.list).mockResolvedValue([]);
});

function showList(executorId: number | null, mine = false, archive = false) {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 2, login: 'test', full_name: 'Тестовый пользователь', role: 'manager', executor_id: executorId },
    loading: false, login: vi.fn(), logout: vi.fn(),
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><NaryadList mine={mine} archive={archive} /></MemoryRouter>
    </QueryClientProvider>,
  );
}

it('скрывает создание на главной для исполнителя и оставляет его менеджеру', async () => {
  const executor = showList(3);
  expect(screen.queryByRole('button', { name: /новый наряд/i })).toBeNull();
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledWith(expect.objectContaining({ scope: 'active' })));
  executor.unmount();
  showList(null);
  expect(screen.getByRole('button', { name: /новый наряд/i })).toBeInTheDocument();
});

it('показывает в архиве закрытые статусы и запрашивает первую страницу с последними нарядами', async () => {
  showList(null, false, true);
  expect(screen.getByRole('heading', { name: 'Архив нарядов' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /новый наряд/i })).toBeNull();
  expect(screen.queryByText('Просроченные')).toBeNull();
  expect(screen.getByRole('option', { name: 'Выполнен' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Отменён' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Новый' })).toBeNull();
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledWith(expect.objectContaining({
    scope: 'archive', page: '1', per_page: '50', sort_by: 'id', sort_dir: 'desc',
  })));
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'done' } });
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledWith(expect.objectContaining({ scope: 'archive', status: 'done' })));
});

it('загружает архив только после перехода и не обновляет его после ухода со страницы', async () => {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 2, login: 'test', full_name: 'Менеджер', role: 'manager', executor_id: null },
    loading: false, login: vi.fn(), logout: vi.fn(),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/naryads']}>
        <Link to="/archive">Архив</Link><Link to="/naryads">Наряды</Link>
        <Routes>
          <Route path="/naryads" element={<NaryadList key="active" />} />
          <Route path="/archive" element={<NaryadList key="archive" archive />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledTimes(1));
  expect(vi.mocked(api.naryads.list).mock.calls[0][0].scope).toBe('active');
  expect(screen.queryByRole('option', { name: 'Выполнен' })).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Архив' }));
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledWith(expect.objectContaining({ scope: 'archive' })));
  fireEvent.click(screen.getByRole('link', { name: 'Наряды' }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Все наряды' })).toBeInTheDocument());
  await client.invalidateQueries({ queryKey: ['naryads'] });
  expect(vi.mocked(api.naryads.list).mock.calls.filter(([params]) => params.scope === 'archive')).toHaveLength(1);
});

it('заменяет раздел «Позже» на даты будущих нарядов', async () => {
  vi.mocked(api.naryads.list).mockResolvedValue({
    data: [{ id: 99, title: 'Будущий наряд', planned_date: '2099-12-31', status: 'new', work_items: [] }],
    total: 1, page: 1, per_page: 50,
  });
  showList(null);
  expect(await screen.findByText('31.12.2099 (1)')).toBeInTheDocument();
  expect(screen.queryByText(/Позже/)).toBeNull();
});

it('запрашивает свои наряды и даёт отфильтровать их по статусу', async () => {
  showList(3, true);
  expect(screen.getByRole('heading', { name: 'Мои наряды' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Все исполнители' })).toBeNull();
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'in_progress' } });
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledWith(
    expect.objectContaining({ scope: 'mine', status: 'in_progress' }),
  ));
});
