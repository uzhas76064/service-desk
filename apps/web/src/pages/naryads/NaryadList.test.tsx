import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../api.js';
import { useAuth } from '../../auth.js';
import { NaryadList } from './NaryadList.js';
import { naryadFixture } from './test-data.js';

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
  sessionStorage.clear();
  vi.mocked(api.naryads.list).mockResolvedValue({ data: [], total: 0, page: 1, per_page: 50 });
  vi.mocked(api.executors.list).mockResolvedValue([]);
  vi.mocked(api.workTypes.list).mockResolvedValue([]);
});

afterEach(() => vi.restoreAllMocks());

it('отправляет один запрос после быстрого ввода поиска и сохраняет текст в URL', async () => {
  showNavigation();
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledTimes(1));
  const input = screen.getByPlaceholderText(/Поиск по названию/);
  for (const text of ['С', 'Си', 'Син', 'Синт', 'Синте', 'Синтет', 'Синтети']) {
    fireEvent.change(input, { target: { value: text } });
  }
  expect(input).toHaveValue('Синтети');
  expect(screen.getByLabelText('Адрес').textContent).toContain('search=');
  await waitFor(() => expect(api.naryads.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: 'Синтети', page: '1' }),
  ));
  expect(api.naryads.list).toHaveBeenCalledTimes(2);
});

function LocationDisplay() {
  const { pathname, search } = useLocation();
  return <output aria-label="Адрес">{pathname + search}</output>;
}

function showNavigation(initialEntry = '/naryads') {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 2, login: 'test', full_name: 'Исполнитель', role: 'manager', executor_id: 3 },
    loading: false, login: vi.fn(), logout: vi.fn(),
  });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Link to="/naryads">Наряды</Link>
        <Link to="/my-naryads">Мои наряды</Link>
        <Link to="/archive">Архив</Link>
        <Link to="/executors">Исполнители</Link>
        <LocationDisplay />
        <Routes>
          <Route path="/naryads" element={<NaryadList key="active" />} />
          <Route path="/my-naryads" element={<NaryadList key="mine" mine />} />
          <Route path="/archive" element={<NaryadList key="archive" archive />} />
          <Route path="/executors" element={<h2>Исполнители</h2>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it.each([false, true])('сортирует по дате по убыванию по умолчанию (mine=%s)', async (mine) => {
  showList(3, mine);
  await waitFor(() => expect(api.naryads.list).toHaveBeenCalledWith(expect.objectContaining({
    scope: mine ? 'mine' : 'active', sort_by: 'planned_date', sort_dir: 'desc',
  })));
});

it('сохраняет фильтры, сортировку и страницу при переходах между разделами', async () => {
  vi.mocked(api.naryads.list).mockImplementation(async (params) => ({
    data: [naryadFixture({ title: 'Тестовый наряд', planned_date: '2099-12-31' })],
    total: 150, page: Number(params.page), per_page: Number(params.per_page),
  }));
  showNavigation('/naryads?sort_dir=desc');
  await screen.findByText('31.12.2099 (1)');
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'assigned' } });
  fireEvent.change(screen.getByPlaceholderText(/Поиск по названию/), { target: { value: 'Тест' } });
  fireEvent.change(screen.getByTitle('С даты'), { target: { value: '2099-01-01' } });
  fireEvent.click(await screen.findByRole('columnheader', { name: 'Дата' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Вперёд' }));
  await waitFor(() => expect(api.naryads.list).toHaveBeenLastCalledWith(expect.objectContaining({
    scope: 'active', status: 'assigned', search: 'Тест', date_from: '2099-01-01',
    sort_by: 'planned_date', sort_dir: 'asc', page: '2',
  })));

  fireEvent.click(screen.getByRole('link', { name: 'Мои наряды' }));
  expect(screen.getAllByRole('combobox')[0]).toHaveValue('');
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'in_progress' } });
  fireEvent.click(screen.getByRole('link', { name: 'Архив' }));
  expect(screen.getAllByRole('combobox')[0]).toHaveValue('');
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'done' } });

  fireEvent.click(screen.getByRole('link', { name: 'Наряды' }));
  await waitFor(() => expect(screen.getAllByRole('combobox')[0]).toHaveValue('assigned'));
  expect(screen.getByPlaceholderText(/Поиск по названию/)).toHaveValue('Тест');
  expect(screen.getByTitle('С даты')).toHaveValue('2099-01-01');
  expect(screen.getByLabelText('Адрес').textContent).toContain('page=2');
  expect(screen.getByLabelText('Адрес').textContent).toContain('sort_dir=asc');

  fireEvent.click(screen.getByRole('link', { name: 'Мои наряды' }));
  await waitFor(() => expect(screen.getAllByRole('combobox')[0]).toHaveValue('in_progress'));
  fireEvent.click(screen.getByRole('link', { name: 'Архив' }));
  await waitFor(() => expect(screen.getAllByRole('combobox')[0]).toHaveValue('done'));
});

it('использует фильтры из прямой ссылки и запоминает их очистку', async () => {
  const first = showNavigation('/naryads?status=assigned&search=Старый');
  await screen.findByText('Нарядов не найдено');
  first.unmount();

  showNavigation('/naryads?status=new');
  expect(screen.getAllByRole('combobox')[0]).toHaveValue('new');
  expect(screen.getByPlaceholderText(/Поиск по названию/)).toHaveValue('');
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '' } });
  fireEvent.click(screen.getByRole('link', { name: 'Исполнители' }));
  fireEvent.click(screen.getByRole('link', { name: 'Наряды' }));
  await waitFor(() => expect(screen.getAllByRole('combobox')[0]).toHaveValue(''));
});

it('не переносит фильтры между пользователями', async () => {
  const first = showNavigation('/naryads?status=assigned&search=Тест');
  await screen.findByText('Нарядов не найдено');
  first.unmount();

  vi.mocked(useAuth).mockReturnValue({
    user: { id: 7, login: 'other', full_name: 'Другой пользователь', role: 'manager', executor_id: null },
    loading: false, login: vi.fn(), logout: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/naryads']}><NaryadList /></MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getAllByRole('combobox')[0]).toHaveValue('');
  expect(screen.getByPlaceholderText(/Поиск по названию/)).toHaveValue('');
});

it('позволяет менять фильтры при недоступном хранилище браузера', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage disabled'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage disabled'); });
  showNavigation();
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'assigned' } });
  await waitFor(() => expect(api.naryads.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'assigned' })));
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
    data: [naryadFixture({ title: 'Будущий наряд', planned_date: '2099-12-31' })],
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
