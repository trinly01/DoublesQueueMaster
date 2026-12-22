import { describe, it, expect } from 'vitest';
import { isProActive, PRO_WINDOW_MS } from './useProFeatures';

const NOW = new Date('2026-12-22T12:00:00Z').getTime();

describe('isProActive', () => {
  it('true for a payment inside the 30-day window', () => {
    const recent = new Date(NOW - 5 * 24 * 60 * 60 * 1000).toISOString();
    expect(isProActive(recent, NOW)).toBe(true);
  });
  it('true at the very edge of the window boundary minus epsilon', () => {
    const edge = new Date(NOW - PRO_WINDOW_MS + 1000).toISOString();
    expect(isProActive(edge, NOW)).toBe(true);
  });
  it('false once the window has passed', () => {
    const old = new Date(NOW - PRO_WINDOW_MS - 1000).toISOString();
    expect(isProActive(old, NOW)).toBe(false);
  });
  it('false when never paid', () => {
    expect(isProActive(null, NOW)).toBe(false);
    expect(isProActive(undefined, NOW)).toBe(false);
    expect(isProActive('', NOW)).toBe(false);
  });
  it('false for garbage dates instead of throwing', () => {
    expect(isProActive('not-a-date', NOW)).toBe(false);
  });
  it('future payments count as active (clock skew tolerance)', () => {
    const future = new Date(NOW + 60 * 1000).toISOString();
    expect(isProActive(future, NOW)).toBe(true);
  });
});
