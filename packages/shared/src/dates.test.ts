import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateRange,
  isIsoDate,
  monthBounds,
  startOfDayInstant,
  timeInTimeZone,
  todayInTimeZone,
  weekDates,
  dayOfWeekIndex,
  weekStartOf,
} from './dates';

describe('dates', () => {
  it('validates calendar dates', () => {
    expect(isIsoDate('2026-10-08')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-10-8')).toBe(false);
  });

  it('computes today in Asia/Bishkek (UTC+6)', () => {
    // 2026-10-08 18:30 UTC = 2026-10-09 00:30 in Bishkek
    const instant = new Date('2026-10-08T18:30:00Z');
    expect(todayInTimeZone('Asia/Bishkek', instant)).toBe('2026-10-09');
    expect(todayInTimeZone('UTC', instant)).toBe('2026-10-08');
    expect(timeInTimeZone('Asia/Bishkek', instant)).toBe('00:30');
  });

  it('finds the start of a day in the club time zone', () => {
    expect(startOfDayInstant('2026-10-09', 'Asia/Bishkek').toISOString()).toBe(
      '2026-10-08T18:00:00.000Z',
    );
  });

  it('works with weeks starting on Wednesday', () => {
    expect(weekStartOf('2026-10-08')).toBe('2026-10-07'); // Thursday → Wednesday
    expect(weekStartOf('2026-10-13')).toBe('2026-10-07'); // Tuesday → Wednesday
    expect(weekStartOf('2026-10-07')).toBe('2026-10-07');
    expect(weekStartOf('2026-10-14')).toBe('2026-10-14'); // the next week starts
    expect(dayOfWeekIndex('2026-10-07')).toBe(0);
    expect(dayOfWeekIndex('2026-10-13')).toBe(6);
    expect(weekDates('2026-10-07')).toEqual([
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
      '2026-10-10',
      '2026-10-11',
      '2026-10-12',
      '2026-10-13',
    ]);
  });

  it('does date arithmetic across months', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(dateRange('2026-02-27', '2026-03-01')).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
    ]);
    expect(monthBounds('2026-02-14')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
});
