import { afterEach, describe, expect, it } from 'vitest';
import { now, resetClock, useClock } from '../../src/core/clock.js';

afterEach(() => {
  resetClock();
});

describe('now', () => {
  it('returns the injected clock', () => {
    useClock(() => new Date('2026-12-13T00:00:00.000Z'));
    expect(now().toISOString()).toBe('2026-12-13T00:00:00.000Z');
  });

  it('returns to the real clock after reset', () => {
    useClock(() => new Date('2020-01-01T00:00:00.000Z'));
    resetClock();
    const delta = Math.abs(now().getTime() - Date.now());
    expect(delta).toBeLessThan(2000);
  });
});
