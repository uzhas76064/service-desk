import { describe, it, expect } from 'vitest';
import { normalizePhone, extractPhones } from './phone.js';

describe('normalizePhone', () => {
  it('normalizes +7 format', () => {
    expect(normalizePhone('+7 916 111-22-33')).toBe('+79161112233');
  });

  it('normalizes 8 format', () => {
    expect(normalizePhone('8(495)123-45-67')).toBe('+74951234567');
  });

  it('returns null for empty input', () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });

  it('returns null for non-phone text', () => {
    expect(normalizePhone('позвонить')).toBeNull();
  });
});

describe('extractPhones', () => {
  it('extracts multiple phones', () => {
    expect(extractPhones('+7 916 111-22-33, 8(495)123-45-67')).toEqual([
      '+79161112233',
      '+74951234567',
    ]);
  });

  it('deduplicates', () => {
    expect(extractPhones('+79161112233 8-916-111-22-33')).toEqual(['+79161112233']);
  });

  it('handles messy Access-style contacts', () => {
    const raw = 'Иванов Пётр 89161112233 / Сидорова 8(495) 777-88-99';
    const result = extractPhones(raw);
    expect(result).toEqual(['+79161112233', '+74957778899']);
  });
});
