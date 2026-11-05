import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBadge, PriorityBadge, STATUS_LABELS } from './StatusBadge.js';

describe('StatusBadge', () => {
  it('renders correct label for each status', () => {
    const statuses = ['new', 'assigned', 'accepted', 'in_progress', 'on_hold', 'done', 'cancelled'];
    for (const status of statuses) {
      const { unmount } = render(<StatusBadge status={status} />);
      expect(screen.getByText(STATUS_LABELS[status])).toBeInTheDocument();
      unmount();
    }
  });

  it('applies status-specific CSS class', () => {
    const { container } = render(<StatusBadge status="done" />);
    expect(container.querySelector('.badge-done')).toBeInTheDocument();
  });

  it('falls back to raw status for unknown values', () => {
    render(<StatusBadge status="unknown_status" />);
    expect(screen.getByText('unknown_status')).toBeInTheDocument();
  });
});

describe('PriorityBadge', () => {
  it('renders badge for urgent priority', () => {
    render(<PriorityBadge priority="urgent" />);
    expect(screen.getByText('Срочный')).toBeInTheDocument();
  });

  it('renders nothing for normal priority', () => {
    const { container } = render(<PriorityBadge priority="normal" />);
    expect(container.innerHTML).toBe('');
  });
});
