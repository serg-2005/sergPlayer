import { describe, expect, it } from 'vitest';
import { formatCalendar, formatClock } from '../../src/core/utils';

describe('timezone offset display', () => {
  const base = new Date(Date.UTC(2026, 0, 15, 12, 0, 0));

  it('renders 24-hour time from UTC plus the configured offset', () => {
    expect(formatClock(base, 0)).toBe('12:00');
    expect(formatClock(base, 3)).toBe('15:00');
    expect(formatClock(base, -5)).toBe('07:00');
  });

  it('rolls across midnight in 24-hour format', () => {
    const late = new Date(Date.UTC(2026, 0, 15, 23, 30, 0));
    expect(formatClock(late, 2)).toBe('01:30');
    expect(formatClock(late, 0)).toBe('23:30');
  });

  it('keeps leading zeroes', () => {
    expect(formatClock(new Date(Date.UTC(2026, 0, 15, 9, 5, 0)), 0)).toBe('09:05');
  });

  it('shifts the calendar date and uses the interface language', () => {
    expect(formatCalendar(base, 12)).not.toBe(formatCalendar(base, 0));
    expect(formatCalendar(new Date(Date.UTC(2026, 10, 24, 12)), 0, 'ru')).toBe('24 ноября');
    expect(formatCalendar(new Date(Date.UTC(2026, 10, 24, 12)), 0, 'en')).toBe('November 24');
  });
});
