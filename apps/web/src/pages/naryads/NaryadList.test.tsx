import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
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

function showList(executorId: number | null, mine = false) {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 2, login: 'test', full_name: 'Тестовый пользователь', role: 'manager', executor_id: executorId },
    loading: false, login: vi.fn(), logout: vi.fn(),
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><NaryadList mine={mine} /></MemoryRouter>
    </QueryClientProvider>,
  );
}

it('скрывает создание на главной для исполнителя и оставляет его менеджеру', async () => {
  const executor = showList(3);
  expect(screen.queryByRole('button', { name: /новый наряд/i })).toBeNull();
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledWith(expect.objectContaining({ scope: 'current' })));
  executor.unmount();
  showList(null);
  expect(screen.getByRole('button', { name: /новый наряд/i })).toBeInTheDocument();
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
