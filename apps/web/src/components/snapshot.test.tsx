import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { StatusBadge, PriorityBadge } from './StatusBadge.js';
import { Modal } from './Modal.js';
import { Confirm } from './Confirm.js';

describe('Snapshot — StatusBadge', () => {
  it.each(['new', 'assigned', 'accepted', 'in_progress', 'on_hold', 'done', 'cancelled'] as const)(
    'status=%s',
    (status) => {
      const { container } = render(<StatusBadge status={status} />);
      expect(container.innerHTML).toMatchSnapshot();
    },
  );
});

describe('Snapshot — PriorityBadge', () => {
  it('urgent', () => {
    const { container } = render(<PriorityBadge priority="urgent" />);
    expect(container.innerHTML).toMatchSnapshot();
  });

  it('normal (empty)', () => {
    const { container } = render(<PriorityBadge priority="normal" />);
    expect(container.innerHTML).toMatchSnapshot();
  });
});

describe('Snapshot — Modal', () => {
  it('basic modal', () => {
    const { container } = render(
      <Modal title="Заголовок" onClose={() => {}}>
        <p>Содержимое</p>
      </Modal>,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });

  it('modal with footer', () => {
    const { container } = render(
      <Modal title="С футером" onClose={() => {}} footer={<button>Сохранить</button>}>
        <p>Body</p>
      </Modal>,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });
});

describe('Snapshot — Confirm', () => {
  it('default confirm', () => {
    const { container } = render(
      <Confirm title="Удалить?" message="Подтвердите" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });

  it('danger confirm', () => {
    const { container } = render(
      <Confirm title="Опасно!" message="Необратимое действие" danger confirmLabel="Да, удалить" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });
});
