import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import type { PortalStatus, PortalSummary } from '@service-desk/shared';
import { Overview } from './Overview.js';

it('сохраняет поиск, вкладки, фильтр статуса и порядок клиентского списка', () => {
  const items: PortalSummary[] = (['working', 'done', 'draft', 'question', 'cancelled'] as PortalStatus[]).map((status, i) => ({
    id: String(i), status, number: `TEST-${i}`, type: 'Тест', problem: `Проверка ${status}`,
    priority: 'normal', created: `2026-01-0${i + 1}T00:00:00Z`, updated: `2026-01-0${i + 1}T00:00:00Z`,
    deadline: null, unread: false, equipment: null, engineer: null,
  }));
  render(<MemoryRouter><Overview items={items} pending={false} error={null} /></MemoryRouter>);
  expect(screen.getAllByRole('link', { name: /TEST-/ }).map((e) => e.getAttribute('href')))
    .toEqual(['/requests/3', '/requests/0']);
  fireEvent.change(screen.getByRole('textbox', { name: 'Поиск заявок' }), { target: { value: '  WORKING  ' } });
  expect(screen.getAllByRole('link', { name: /TEST-/ })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Завершённые' }));
  expect(screen.getByRole('textbox', { name: 'Поиск заявок' })).toHaveValue('');
  expect(screen.getAllByRole('link', { name: /TEST-/ })).toHaveLength(2);
  fireEvent.change(screen.getByRole('combobox', { name: 'Статус' }), { target: { value: 'done' } });
  expect(screen.getAllByRole('link', { name: /TEST-/ })).toHaveLength(1);
  fireEvent.change(screen.getByRole('combobox', { name: 'Статус' }), { target: { value: 'all' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Сортировка' }), { target: { value: 'old' } });
  expect(screen.getAllByRole('link', { name: /TEST-/ }).map((e) => e.getAttribute('href')))
    .toEqual(['/requests/1', '/requests/4']);
  expect(items.map((item) => item.id)).toEqual(['0', '1', '2', '3', '4']);
});
