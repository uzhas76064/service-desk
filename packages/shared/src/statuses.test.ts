import { describe, it, expect } from 'vitest';
import { canTransition } from './statuses.js';

describe('canTransition', () => {
  it('allows new → assigned', () => {
    expect(canTransition('new', 'assigned')).toBe(true);
  });

  it('allows new → accepted (pool grab)', () => {
    expect(canTransition('new', 'accepted')).toBe(true);
  });

  it('denies new → in_progress (skip)', () => {
    expect(canTransition('new', 'in_progress')).toBe(false);
  });

  it('allows done → in_progress (manager reopen)', () => {
    expect(canTransition('done', 'in_progress')).toBe(true);
  });

  it('denies cancelled → anything', () => {
    expect(canTransition('cancelled', 'new')).toBe(false);
    expect(canTransition('cancelled', 'done')).toBe(false);
  });

  it('allows any active → cancelled', () => {
    expect(canTransition('new', 'cancelled')).toBe(true);
    expect(canTransition('assigned', 'cancelled')).toBe(true);
    expect(canTransition('accepted', 'cancelled')).toBe(true);
    expect(canTransition('in_progress', 'cancelled')).toBe(true);
    expect(canTransition('on_hold', 'cancelled')).toBe(true);
  });

  it('allows on_hold → accepted and in_progress', () => {
    expect(canTransition('on_hold', 'accepted')).toBe(true);
    expect(canTransition('on_hold', 'in_progress')).toBe(true);
  });
});
