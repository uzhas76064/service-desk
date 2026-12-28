import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { StatusActions } from './StatusActions.js';
import { naryadFixture } from './test-data.js';

it('показывает назначенного исполнителя и явно обозначает отметку из панели', () => {
  const onStatusChange = vi.fn();
  render(<StatusActions naryad={naryadFixture({ status: 'assigned', executor_id: 7, version: 2 })}
    executorName="Максим — тестовый исполнитель" onStatusChange={onStatusChange} isPending={false} />);

  expect(screen.getByText(/Исполнитель: Максим/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Отметить принятие' }));
  expect(onStatusChange).toHaveBeenCalledWith({ status: 'accepted', version: 2 });
});

it('скрывает рабочие этапы у наряда без исполнителя', () => {
  render(<StatusActions naryad={naryadFixture()}
    onStatusChange={vi.fn()} isPending={false} />);

  expect(screen.queryByRole('button', { name: 'Отметить принятие' })).not.toBeInTheDocument();
  expect(screen.getByText(/назначьте исполнителя/)).toBeInTheDocument();
});
