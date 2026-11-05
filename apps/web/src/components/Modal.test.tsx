import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Modal } from './Modal.js';

describe('Modal', () => {
  it('renders title and children', () => {
    render(
      <Modal title="Тест" onClose={() => {}}>
        <p>Содержимое</p>
      </Modal>,
    );
    expect(screen.getByText('Тест')).toBeInTheDocument();
    expect(screen.getByText('Содержимое')).toBeInTheDocument();
  });

  it('renders footer when provided', () => {
    render(
      <Modal title="С футером" onClose={() => {}} footer={<button>Ок</button>}>
        <p>Body</p>
      </Modal>,
    );
    expect(screen.getByText('Ок')).toBeInTheDocument();
  });

  it('does not render footer when not provided', () => {
    const { container } = render(
      <Modal title="Без футера" onClose={() => {}}>
        <p>Body</p>
      </Modal>,
    );
    expect(container.querySelector('.modal-footer')).not.toBeInTheDocument();
  });

  it('calls onClose when close button clicked', () => {
    const onClose = vi.fn();
    render(
      <Modal title="Закрыть" onClose={onClose}>
        <p>Body</p>
      </Modal>,
    );
    fireEvent.click(screen.getByText('✕'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('calls onClose when overlay clicked', () => {
    const onClose = vi.fn();
    const { container } = render(
      <Modal title="Overlay" onClose={onClose}>
        <p>Body</p>
      </Modal>,
    );
    fireEvent.mouseDown(container.querySelector('.modal-overlay')!);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not close when modal content clicked', () => {
    const onClose = vi.fn();
    const { container } = render(
      <Modal title="Content" onClose={onClose}>
        <p>Body</p>
      </Modal>,
    );
    fireEvent.mouseDown(container.querySelector('.modal')!);
    expect(onClose).not.toHaveBeenCalled();
  });
});
