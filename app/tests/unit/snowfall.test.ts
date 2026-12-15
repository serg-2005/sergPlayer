import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSnowSeason } from '../../src/ui/components/Snowfall';
import { beginBusy, busyVisible, endBusy, resetBusyForTest } from '../../src/store/busy';

describe('isSnowSeason (Dec 15 - Jan 15)', () => {
  it('activates strictly from December 15 through January 15', () => {
    expect(isSnowSeason(new Date(2026, 11, 14))).toBe(false);
    expect(isSnowSeason(new Date(2026, 11, 15))).toBe(true);
    expect(isSnowSeason(new Date(2026, 11, 31))).toBe(true);
    expect(isSnowSeason(new Date(2027, 0, 1))).toBe(true);
    expect(isSnowSeason(new Date(2027, 0, 15))).toBe(true);
    expect(isSnowSeason(new Date(2027, 0, 16))).toBe(false);
    expect(isSnowSeason(new Date(2026, 6, 1))).toBe(false);
  });
});

describe('busy preloader delay gating', () => {
  afterEach(() => {
    resetBusyForTest();
    vi.useRealTimers();
  });

  it('never shows preloader when operation finishes before 280ms', () => {
    vi.useFakeTimers();
    const tok = beginBusy();
    vi.advanceTimersByTime(150);
    expect(busyVisible.value).toBe(false);
    endBusy(tok);
    vi.advanceTimersByTime(500);
    expect(busyVisible.value).toBe(false);
  });

  it('shows preloader after 280ms pause and keeps minimum visible window', () => {
    vi.useFakeTimers();
    const tok = beginBusy();
    vi.advanceTimersByTime(300);
    expect(busyVisible.value).toBe(true);
    endBusy(tok);
    expect(busyVisible.value).toBe(true);
    vi.advanceTimersByTime(400);
    expect(busyVisible.value).toBe(false);
  });
});
