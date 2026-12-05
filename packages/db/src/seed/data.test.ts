import { computeDay } from '@club/shared';
import { describe, expect, it } from 'vitest';
import { EXERCISE_SEED, PLAN_ITEM_SEED } from './data';

describe('seed dictionaries', () => {
  it('a day exactly at the seeded minimums gives 979 points and "minimum met"', () => {
    const exercises = EXERCISE_SEED.map((e) => ({
      id: e.code,
      minValue: e.minValue,
      pointsPerUnit: e.pointsPerUnit,
      fullValue: null,
      isActive: true,
    }));
    const values = Object.fromEntries(EXERCISE_SEED.map((e) => [e.code, e.minValue]));
    const result = computeDay(exercises, values);
    expect(EXERCISE_SEED).toHaveLength(13);
    expect(result.totalPoints).toBe(979);
    expect(result.status).toBe('MIN_MET');
  });

  it('has 8 daily plan items, 3 counters and 4 results', () => {
    const byBlock = (b: string) => PLAN_ITEM_SEED.filter((p) => p.block === b).length;
    expect(byBlock('DAILY_CHECK')).toBe(8);
    expect(byBlock('WEEKLY_COUNT')).toBe(3);
    expect(byBlock('WEEKLY_RESULT')).toBe(4);
    expect(new Set(PLAN_ITEM_SEED.map((p) => p.code)).size).toBe(PLAN_ITEM_SEED.length);
  });
});
