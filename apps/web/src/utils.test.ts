import { describe, it, expect } from 'vitest';
import { formatDate } from './utils.js';

describe('formatDate', () => {
  it('formats ISO date', () => {
    expect(formatDate('2024-01-15')).toBe('15.01.2024');
  });

  it('formats ISO datetime (MySQL driver output)', () => {
    expect(formatDate('2024-01-15T00:00:00.000Z')).toBe('15.01.2024');
  });

  it('returns dash for null', () => {
    expect(formatDate(null)).toBe('—');
  });

  it('returns dash for undefined', () => {
    expect(formatDate(undefined)).toBe('—');
  });

  it('returns dash for empty string', () => {
    expect(formatDate('')).toBe('—');
  });

  it('rearranges hyphen-separated values (splits as y-m-d)', () => {
    expect(formatDate('not-a-date')).toBe('date.a.not');
  });

  it('returns raw value when parts are missing', () => {
    expect(formatDate('abc')).toBe('abc');
  });

  it('handles date with time portion', () => {
    expect(formatDate('2023-12-31T23:59:59.999Z')).toBe('31.12.2023');
  });
});
