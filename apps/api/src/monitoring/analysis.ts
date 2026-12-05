import {
  addDays,
  type CellState,
  type DayStatus,
  type IsoDate,
  type MonitoringCell,
  type MonitoringDay,
  type MonitoringRequirement,
  type ProgressStatus,
  type ProgressSummary,
  type RequirementState,
  weekStartOf,
} from '@club/shared';

export interface ExerciseInfo {
  id: string;
  code: string;
  label: string;
  minValue: number;
  pointsPerUnit: number;
  isActive: boolean;
  /** The first day the exercise exists; earlier days are not counted against anyone. */
  createdOn: IsoDate;
}

export interface EntryInfo {
  exerciseId: string;
  value: number;
  points: number;
  minValueSnapshot: number;
  pointsPerUnitSnapshot: number;
  enteredAt: Date;
  enteredBy: { id: string; firstName: string; lastName: string } | null;
}

export interface LogInfo {
  date: IsoDate;
  status: DayStatus;
  totalPoints: number;
  updatedAt: Date;
  entries: EntryInfo[];
}

export interface Analysis {
  summary: ProgressSummary;
  requirements: MonitoringRequirement[];
  cells: MonitoringCell[];
  days: MonitoringDay[];
}

export const EMPTY_SUMMARY: ProgressSummary = {
  assigned: 0,
  completed: 0,
  incomplete: 0,
  pending: 0,
  missed: 0,
  minAchieved: 0,
  minNotAchieved: 0,
  requirementsTotal: 0,
  requirementsAchieved: 0,
  requirementsRemaining: 0,
  percent: 0,
  minPercent: 0,
  totalPoints: 0,
  minPoints: 0,
  status: 'NOT_STARTED',
};

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function statusOf(percent: number, assigned: number, anyEntered: boolean): ProgressStatus {
  if (assigned === 0 || !anyEntered) return 'NOT_STARTED';
  if (percent >= 80) return 'ON_TRACK';
  if (percent >= 50) return 'AT_RISK';
  return 'BEHIND';
}

/** Fills the percentages and the status of a summary from its counts. */
export function finishSummary(
  s: Omit<ProgressSummary, 'percent' | 'minPercent' | 'minAchieved' | 'minNotAchieved' | 'status'>,
  anyEntered: boolean,
): ProgressSummary {
  const percent = pct(s.completed, s.assigned);
  return {
    ...s,
    minAchieved: s.completed,
    minNotAchieved: s.incomplete + s.missed,
    percent,
    minPercent: pct(s.completed, s.assigned - s.pending),
    status: statusOf(percent, s.assigned, anyEntered),
  };
}

/** Sums summaries of several people (a team, a trainer, the club). */
export function combine(list: ProgressSummary[]): ProgressSummary {
  const sum = (f: (s: ProgressSummary) => number) => list.reduce((n, s) => n + f(s), 0);
  return finishSummary(
    {
      assigned: sum((s) => s.assigned),
      completed: sum((s) => s.completed),
      incomplete: sum((s) => s.incomplete),
      pending: sum((s) => s.pending),
      missed: sum((s) => s.missed),
      requirementsTotal: sum((s) => s.requirementsTotal),
      requirementsAchieved: sum((s) => s.requirementsAchieved),
      requirementsRemaining: sum((s) => s.requirementsRemaining),
      totalPoints: sum((s) => s.totalPoints),
      minPoints: sum((s) => s.minPoints),
    },
    list.some((s) => s.status !== 'NOT_STARTED'),
  );
}

/**
 * Tasks, minimum requirements and progress of one person over `dates` (already cut at today).
 * The minimum is weekly (Wednesday…Tuesday): one task is one exercise in one week, done once
 * the sum of the week reaches the minimum. A week that has not ended yet is still pending.
 * A day cell shows the value of the day and the state of its week so far.
 * Days before the person (or the exercise) existed are not counted against them.
 */
export function analyze(
  person: { createdOn: IsoDate },
  exercises: ExerciseInfo[],
  logs: LogInfo[],
  dates: IsoDate[],
  today: IsoDate,
): Analysis {
  const logByDate = new Map(logs.map((l) => [l.date, l]));
  // Exercises on the list now, plus switched-off ones that still have values in the period.
  const usedIds = new Set(logs.flatMap((l) => l.entries.map((e) => e.exerciseId)));
  const list = exercises.filter((e) => e.isActive || usedIds.has(e.id));

  interface Task {
    exerciseId: string;
    week: IsoDate;
    min: number;
    pointsPerUnit: number;
    value: number;
    points: number;
    state: CellState;
  }
  const tasks = new Map<string, Task>();
  const cells: MonitoringCell[] = [];
  const days: MonitoringDay[] = [];
  for (const date of dates) {
    if (date < person.createdOn) continue;
    const week = weekStartOf(date);
    const log = logByDate.get(date);
    const entryOf = new Map((log?.entries ?? []).map((e) => [e.exerciseId, e]));
    let completed = 0;
    let assigned = 0;
    for (const ex of list) {
      const entry = entryOf.get(ex.id);
      if (!entry && date < ex.createdOn) continue;
      const key = `${ex.id}|${week}`;
      const task = tasks.get(key) ?? {
        exerciseId: ex.id,
        week,
        min: ex.minValue,
        pointsPerUnit: ex.pointsPerUnit,
        value: 0,
        points: 0,
        state: 'PENDING' as CellState,
      };
      const value = entry?.value ?? 0;
      if (entry) {
        task.min = entry.minValueSnapshot;
        task.pointsPerUnit = entry.pointsPerUnitSnapshot;
      }
      task.value += value;
      task.points += entry?.points ?? 0;
      tasks.set(key, task);
      let state: CellState;
      if (task.value >= task.min) state = 'DONE';
      else if (value > 0) state = 'INCOMPLETE';
      else state = addDays(week, 6) < today ? 'MISSED' : 'PENDING';
      assigned++;
      if (state === 'DONE') completed++;
      cells.push({
        date,
        exerciseId: ex.id,
        code: ex.code,
        label: ex.label,
        value,
        min: task.min,
        pointsPerUnit: task.pointsPerUnit,
        points: entry?.points ?? 0,
        state,
        enteredAt: entry ? entry.enteredAt.toISOString() : null,
        enteredBy: entry?.enteredBy ?? null,
      });
    }
    days.push({
      date,
      status: log?.status ?? 'NOT_FILLED',
      totalPoints: log?.totalPoints ?? 0,
      enteredAt: log && log.entries.length > 0 ? log.updatedAt.toISOString() : null,
      completed,
      assigned,
    });
  }
  for (const task of tasks.values()) {
    const weekOver = addDays(task.week, 6) < today;
    if (task.value >= task.min) task.state = 'DONE';
    else if (!weekOver) task.state = 'PENDING';
    else task.state = task.value > 0 ? 'INCOMPLETE' : 'MISSED';
  }
  const allTasks = [...tasks.values()];

  const requirements: MonitoringRequirement[] = list
    .map((ex): MonitoringRequirement | null => {
      const own = allTasks.filter((t) => t.exerciseId === ex.id);
      if (own.length === 0) return null;
      const actual = own.reduce((n, t) => n + t.value, 0);
      const done = own.filter((t) => t.state === 'DONE').length;
      const overdue = own.some((t) => t.state === 'MISSED' || t.state === 'INCOMPLETE');
      let state: RequirementState;
      if (actual === 0) state = 'NOT_STARTED';
      else if (overdue) state = 'NOT_ACHIEVED';
      else if (done === own.length) state = 'ACHIEVED';
      else state = 'IN_PROGRESS';
      return {
        exerciseId: ex.id,
        code: ex.code,
        label: ex.label,
        minPerDay: ex.minValue,
        pointsPerUnit: ex.pointsPerUnit,
        days: own.length,
        daysAchieved: done,
        required: own.reduce((n, t) => n + t.min, 0),
        actual,
        missing: own.reduce((n, t) => n + Math.max(0, t.min - t.value), 0),
        requiredPoints: own.reduce((n, t) => n + t.min * t.pointsPerUnit, 0),
        actualPoints: own.reduce((n, t) => n + t.points, 0),
        state,
      };
    })
    .filter((r): r is MonitoringRequirement => r !== null);

  const count = (state: CellState) => allTasks.filter((t) => t.state === state).length;
  const summary = finishSummary(
    {
      assigned: allTasks.length,
      completed: count('DONE'),
      incomplete: count('INCOMPLETE'),
      pending: count('PENDING'),
      missed: count('MISSED'),
      requirementsTotal: requirements.length,
      requirementsAchieved: requirements.filter((r) => r.state === 'ACHIEVED').length,
      requirementsRemaining: requirements.filter((r) => r.state !== 'ACHIEVED').length,
      totalPoints: days.reduce((n, d) => n + d.totalPoints, 0),
      minPoints: allTasks.reduce((n, t) => n + t.min * t.pointsPerUnit, 0),
    },
    cells.some((c) => c.value > 0),
  );
  return { summary, requirements, cells, days };
}
