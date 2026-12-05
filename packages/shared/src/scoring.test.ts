import { describe, expect, it } from 'vitest';
import { computeDay, computeWeekToDate, type ScoringExercise } from './scoring';

// The 13 exercises of the default dictionary: [code, minimum, points per unit].
const TABLE: Array<[string, number, number]> = [
  ['К-К', 20, 5],
  ['ЖВШ', 100, 1],
  ['РУС', 21, 4],
  ['ПРТ', 35, 3],
  ['ТХЖ', 2, 50],
  ['ОРЗ', 1, 50],
  ['КИНО', 30, 2],
  ['МЗК', 21, 5],
  ['АВБН', 3, 15],
  ['КН', 1, 50],
  ['АДБ', 30, 2],
  ['ЖТО', 1, 20],
  ['СБК', 5, 20],
];

function dictionary(fullValues: Record<string, number> = {}): ScoringExercise[] {
  return TABLE.map(([code, minValue, pointsPerUnit]) => ({
    id: code,
    minValue,
    pointsPerUnit,
    fullValue: fullValues[code] ?? null,
    isActive: true,
  }));
}

function minimums(): Record<string, number> {
  return Object.fromEntries(TABLE.map(([code, min]) => [code, min]));
}

describe('computeDay', () => {
  it('gives 979 points and "minimum met" for a day closed exactly at the minimums', () => {
    const result = computeDay(dictionary(), minimums());
    expect(result.totalPoints).toBe(979);
    expect(result.status).toBe('MIN_MET');
    expect(result.minReachedCount).toBe(13);
    expect(result.activeCount).toBe(13);
    expect(result.fullNormEnabled).toBe(false);
  });

  it('is "not filled" when there is no value above zero', () => {
    expect(computeDay(dictionary(), {}).status).toBe('NOT_FILLED');
    const zeros = Object.fromEntries(TABLE.map(([code]) => [code, 0]));
    const result = computeDay(dictionary(), zeros);
    expect(result.status).toBe('NOT_FILLED');
    expect(result.totalPoints).toBe(0);
  });

  it('is "below minimum" when one exercise is short, and still counts every unit', () => {
    const values = { ...minimums(), 'К-К': 19 };
    const result = computeDay(dictionary(), values);
    expect(result.status).toBe('BELOW_MIN');
    expect(result.totalPoints).toBe(979 - 5);
    expect(result.minReachedCount).toBe(12);
  });

  it('counts points above the minimum too', () => {
    const result = computeDay(dictionary(), { ...minimums(), ЖВШ: 150 });
    expect(result.totalPoints).toBe(979 + 50);
    expect(result.status).toBe('MIN_MET');
  });

  it('gives points for a partial day', () => {
    const result = computeDay(dictionary(), { ТХЖ: 1 });
    expect(result.status).toBe('BELOW_MIN');
    expect(result.totalPoints).toBe(50);
  });

  it('reaches "full norm" only when norms are set and all are reached', () => {
    const full = { 'К-К': 40, ЖВШ: 200 };
    const atMin = computeDay(dictionary(full), minimums());
    expect(atMin.fullNormEnabled).toBe(true);
    expect(atMin.status).toBe('MIN_MET');

    // Exercises without a full norm use their minimum as the threshold.
    const atFull = computeDay(dictionary(full), { ...minimums(), 'К-К': 40, ЖВШ: 200 });
    expect(atFull.status).toBe('FULL_NORM');
    expect(atFull.totalPoints).toBe(979 + 20 * 5 + 100 * 1);
  });

  it('ignores inactive exercises for the status but keeps their points', () => {
    const exercises = dictionary().map((e) => (e.id === 'СБК' ? { ...e, isActive: false } : e));
    const values = { ...minimums(), СБК: 0 };
    const result = computeDay(exercises, values);
    expect(result.status).toBe('MIN_MET');
    expect(result.activeCount).toBe(12);

    const withInactive = computeDay(exercises, { ...minimums(), СБК: 1 });
    expect(withInactive.totalPoints).toBe(979 - 100 + 20);
  });

  it('uses snapshot parameters given per exercise', () => {
    const exercises = dictionary().map((e) => (e.id === 'ЖВШ' ? { ...e, pointsPerUnit: 2 } : e));
    expect(computeDay(exercises, minimums()).totalPoints).toBe(979 + 100);
  });
});

describe('computeWeekToDate', () => {
  const ex: ScoringExercise[] = [
    { id: 'A', minValue: 20, pointsPerUnit: 5, fullValue: null, isActive: true },
    { id: 'B', minValue: 1, pointsPerUnit: 50, fullValue: null, isActive: true },
  ];

  it('adds the days of the week up: the minimum is for the week, not for each day', () => {
    expect(computeWeekToDate(ex, [{ A: 5, B: 1 }]).status).toBe('BELOW_MIN');
    expect(computeWeekToDate(ex, [{ A: 5, B: 1 }, { A: 10 }]).status).toBe('BELOW_MIN');
    const met = computeWeekToDate(ex, [{ A: 5, B: 1 }, { A: 10 }, { A: 5 }]);
    expect(met.status).toBe('MIN_MET');
    expect(met.minReachedCount).toBe(2);
  });

  it('keeps a day with nothing entered "not filled", even when the week is met', () => {
    expect(computeWeekToDate(ex, [{ A: 20, B: 1 }, {}]).status).toBe('NOT_FILLED');
    expect(computeWeekToDate(ex, [{ A: 20, B: 1 }, { A: 0 }]).status).toBe('NOT_FILLED');
  });
});
