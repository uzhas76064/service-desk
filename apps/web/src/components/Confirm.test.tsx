import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Confirm } from './Confirm.js';

describe('Confirm', () => {
  it('renders title and message', () => {
    render(
      <Confirm
        title="Удалить?"
        message="Это действие необратимо"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByText('Удалить?')).toBeInTheDocument();
    expect(screen.getByText('Это действие необратимо')).toBeInTheDocument();
  });

  it('uses default confirm label', () => {
    render(
      <Confirm
        title="T"
        message="M"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByText('Подтвердить')).toBeInTheDocument();
  });

  it('uses custom confirm label', () => {
    render(
      <Confirm
        title="T"
        message="M"
        confirmLabel="Да, удалить"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByText('Да, удалить')).toBeInTheDocument();
  });

  it('calls onConfirm when confirm clicked', () => {
    const onConfirm = vi.fn();
    render(
      <Confirm
        title="T"
        message="M"
        onConfirm={onConfirm}
        onCancel={() => {}}
      />,
    );
    fireEvent.click(screen.getByText('Подтвердить'));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('calls onCancel when cancel clicked', () => {
    const onCancel = vi.fn();
    render(
      <Confirm
        title="T"
        message="M"
        onConfirm={() => {}}
        onCancel={onCancel}
      />,
    );
    fireEvent.click(screen.getByText('Отмена'));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('applies danger class when danger=true', () => {
    render(
      <Confirm
        title="T"
        message="M"
        danger
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    const btn = screen.getByText('Подтвердить');
    expect(btn.classList.contains('btn-danger')).toBe(true);
  });

  it('applies primary class when danger is not set', () => {
    render(
      <Confirm
        title="T"
        message="M"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    const btn = screen.getByText('Подтвердить');
    expect(btn.classList.contains('btn-primary')).toBe(true);
  });
});
