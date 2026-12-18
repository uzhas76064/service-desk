import { expect, it } from 'vitest';
import { currentNaryadPeriod } from './calendar.js';

it.each([
  ['2026-12-31T20:59:59Z', { from: '2026-01-01', to: '2027-01-01' }],
  ['2026-12-31T21:00:00Z', { from: '2026-10-01', to: '2028-01-01' }],
  ['2027-03-31T20:59:59Z', { from: '2026-10-01', to: '2028-01-01' }],
  ['2027-03-31T21:00:00Z', { from: '2027-01-01', to: '2028-01-01' }],
])('определяет период по Москве для %s', (date, period) => {
  expect(currentNaryadPeriod(new Date(date))).toEqual(period);
});
