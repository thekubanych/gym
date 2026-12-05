import { type DayStatus, ENTRY_VALUE_MAX, ENTRY_VALUE_MIN } from './domain';

/**
 * Parameters of one exercise as they apply to a particular day:
 * for already entered values these are the snapshots stored with the entry,
 * for new values — the current dictionary.
 */
export interface ScoringExercise {
  id: string;
  minValue: number;
  pointsPerUnit: number;
  fullValue: number | null;
  isActive: boolean;
}

export type DayValues = Readonly<Record<string, number | undefined>>;

export interface DayRowResult {
  exerciseId: string;
  value: number;
  points: number;
  reachedMin: boolean;
  reachedFull: boolean;
}

export interface DayResult {
  totalPoints: number;
  status: DayStatus;
  /** Active exercises at or above their minimum. */
  minReachedCount: number;
  activeCount: number;
  /** The "full norm" status exists only once at least one full norm is set. */
  fullNormEnabled: boolean;
  rows: DayRowResult[];
}

export function isValidEntryValue(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= ENTRY_VALUE_MIN &&
    value <= ENTRY_VALUE_MAX
  );
}

/** Points are given for every unit, below and above the minimum alike. */
export function pointsFor(value: number, pointsPerUnit: number): number {
  return value * pointsPerUnit;
}

/** Threshold of the "full norm" status; exercises without a full norm use their minimum. */
export function fullThreshold(exercise: Pick<ScoringExercise, 'minValue' | 'fullValue'>): number {
  return exercise.fullValue ?? exercise.minValue;
}

/**
 * The single scoring function of the club: points and status of a day.
 * Called by the web client for instant feedback and by the API as the source of truth.
 */
export function computeDay(exercises: readonly ScoringExercise[], values: DayValues): DayResult {
  const active = exercises.filter((e) => e.isActive);
  const fullNormEnabled = active.some((e) => e.fullValue !== null);

  let totalPoints = 0;
  let anyValue = false;
  let minReachedCount = 0;
  let allFull = fullNormEnabled;

  const rows = exercises.map((exercise): DayRowResult => {
    const value = values[exercise.id] ?? 0;
    const points = pointsFor(value, exercise.pointsPerUnit);
    const reachedMin = value >= exercise.minValue;
    const reachedFull = value >= fullThreshold(exercise);
    totalPoints += points;
    if (value > 0) anyValue = true;
    if (exercise.isActive) {
      if (reachedMin) minReachedCount += 1;
      if (!reachedFull) allFull = false;
    }
    return { exerciseId: exercise.id, value, points, reachedMin, reachedFull };
  });

  let status: DayStatus;
  if (!anyValue) status = 'NOT_FILLED';
  else if (allFull) status = 'FULL_NORM';
  else if (minReachedCount === active.length) status = 'MIN_MET';
  else status = 'BELOW_MIN';

  return {
    totalPoints,
    status,
    minReachedCount,
    activeCount: active.length,
    fullNormEnabled,
    rows,
  };
}

/** Values of several days added up per exercise: the week so far. */
export function sumValues(days: readonly DayValues[]): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const day of days) {
    for (const [id, value] of Object.entries(day)) sum[id] = (sum[id] ?? 0) + (value ?? 0);
  }
  return sum;
}

/**
 * The minimum is weekly (Wednesday…Tuesday): what counts is the sum of the week so far.
 * `days` are the days of one week up to and including the day in question, in order.
 * A day with nothing entered stays "not filled"; any other day takes the status of
 * its week so far, so the last filled day of a week carries the result of the week.
 */
export function computeWeekToDate(
  exercises: readonly ScoringExercise[],
  days: readonly DayValues[],
): DayResult {
  const sums = computeDay(exercises, sumValues(days));
  const own = days.at(-1) ?? {};
  const filled = Object.values(own).some((v) => (v ?? 0) > 0);
  return { ...sums, status: filled ? sums.status : 'NOT_FILLED' };
}
