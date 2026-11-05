import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ToastProvider, useToast } from './Toast.js';

function TestTrigger({ title, type }: { title: string; type?: 'success' | 'error' | 'info' }) {
  const toast = useToast();
  return <button onClick={() => toast({ title, type })}>Show</button>;
}

describe('Toast', () => {
  it('shows toast on trigger', async () => {
    render(
      <ToastProvider>
        <TestTrigger title="Успешно!" type="success" />
      </ToastProvider>,
    );
    await act(async () => {
      screen.getByText('Show').click();
    });
    expect(screen.getByText('Успешно!')).toBeInTheDocument();
  });

  it('applies correct type class', async () => {
    const { container } = render(
      <ToastProvider>
        <TestTrigger title="Ошибка" type="error" />
      </ToastProvider>,
    );
    await act(async () => {
      screen.getByText('Show').click();
    });
    expect(container.querySelector('.toast-error')).toBeInTheDocument();
  });

  it('defaults to info type', async () => {
    const { container } = render(
      <ToastProvider>
        <TestTrigger title="Инфо" />
      </ToastProvider>,
    );
    await act(async () => {
      screen.getByText('Show').click();
    });
    expect(container.querySelector('.toast-info')).toBeInTheDocument();
  });

  it('removes toast after timeout', async () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <TestTrigger title="Временный" />
      </ToastProvider>,
    );
    await act(async () => {
      screen.getByText('Show').click();
    });
    expect(screen.getByText('Временный')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(4100);
    });
    expect(screen.queryByText('Временный')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
