import { z } from 'zod';
import { isoDateSchema, type PersonRef, REPORT_LOCALES } from './api';
import { type IsoDate } from './dates';
import { type DayStatus, type Role } from './domain';

// ---------- Monitoring of progress (section 12) ----------
//
// A "task" is one exercise on one day; its "minimum requirement" is the minimum of the exercise.
// Everything below is counted from the real records of the diary, never from stored totals.

/** One exercise on one day. */
export const CELL_STATES = ['DONE', 'INCOMPLETE', 'MISSED', 'PENDING'] as const;
/** done = minimum reached; incomplete = started, below the minimum; missed = a past day with 0;
 * pending = today, nothing entered yet. */
export type CellState = (typeof CELL_STATES)[number];

/** One exercise over the period. */
export type RequirementState = 'ACHIEVED' | 'NOT_ACHIEVED' | 'IN_PROGRESS' | 'NOT_STARTED';
export type ProgressStatus = 'ON_TRACK' | 'AT_RISK' | 'BEHIND' | 'NOT_STARTED';

export const MONITORING_MAX_DAYS = 93;

const uuid = z.uuid();
export const monitoringQuerySchema = z
  .object({ from: isoDateSchema.optional(), to: isoDateSchema.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, 'from must not be after to');
export type MonitoringQuery = z.infer<typeof monitoringQuerySchema>;

export const MONITORING_EXPORT_SCOPES = ['person', 'team', 'coach', 'all'] as const;
export type MonitoringExportScope = (typeof MONITORING_EXPORT_SCOPES)[number];
export const monitoringExportQuerySchema = z
  .object({
    scope: z.enum(MONITORING_EXPORT_SCOPES),
    id: uuid.optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    locale: z.enum(REPORT_LOCALES).default('ky'),
  })
  .refine((q) => q.scope === 'all' || q.id !== undefined, {
    message: 'id is required',
    path: ['id'],
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, 'from must not be after to');
export type MonitoringExportQuery = z.infer<typeof monitoringExportQuerySchema>;

export interface ProgressSummary {
  /** Exercise-days in the period (up to today). */
  assigned: number;
  completed: number;
  incomplete: number;
  pending: number;
  missed: number;
  /** Minimum reached / not reached (= completed / incomplete + missed). */
  minAchieved: number;
  minNotAchieved: number;
  /** Exercises whose requirement is achieved over the whole period, of all exercises. */
  requirementsTotal: number;
  requirementsAchieved: number;
  requirementsRemaining: number;
  /** Completed of assigned, 0..100. */
  percent: number;
  /** Minimums reached of the days that are over (pending not counted), 0..100. */
  minPercent: number;
  /** Points earned over the period (from the saved days). */
  totalPoints: number;
  /** Points the same tasks give when every minimum is just reached: minimum × points per unit. */
  minPoints: number;
  status: ProgressStatus;
}

export interface MonitoringRow extends ProgressSummary {
  id: string;
  firstName: string;
  lastName: string;
  login: string;
  role: Role;
  teamId: string | null;
  teamName: string | null;
  captain: PersonRef | null;
  coach: PersonRef | null;
}

export interface MonitoringTeamSummary extends ProgressSummary {
  id: string;
  name: string;
  coach: PersonRef | null;
  captain: PersonRef | null;
  people: number;
}

export interface MonitoringExerciseLeader {
  exerciseId: string;
  code: string;
  label: string;
  points: number;
  teams: Array<{
    teamId: string;
    teamName: string;
    value: number;
    points: number;
  }>;
  leaders: Array<{
    id: string;
    firstName: string;
    lastName: string;
    role: Role;
    teamName: string | null;
  }>;
}

export interface MonitoringOverview {
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  total: ProgressSummary;
  teams: MonitoringTeamSummary[];
  /** Top captains and participants by actual points for each exercise in the visible scope. */
  exerciseLeaders: MonitoringExerciseLeader[];
  /** The head coach and the administrator also see the trainers' own diaries. */
  trainers: MonitoringRow[] | null;
}

export interface MonitoringTeamResponse {
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  team: { id: string; name: string; coach: PersonRef | null; captain: PersonRef | null };
  total: ProgressSummary;
  /** The captain and the participants. */
  rows: MonitoringRow[];
}

export interface MonitoringCell {
  date: IsoDate;
  exerciseId: string;
  code: string;
  label: string;
  value: number;
  min: number;
  pointsPerUnit: number;
  points: number;
  state: CellState;
  /** When the value was submitted last; null when nothing was entered. */
  enteredAt: string | null;
  enteredBy: PersonRef | null;
}

export interface MonitoringRequirement {
  exerciseId: string;
  code: string;
  label: string;
  /** The minimum per week (Wednesday…Tuesday); `days` and `daysAchieved` count weeks. */
  minPerDay: number;
  pointsPerUnit: number;
  days: number;
  daysAchieved: number;
  /** Minimum × days, and what was actually done. */
  required: number;
  actual: number;
  /** How much is still missing to the minimum over the period. */
  missing: number;
  /** Points at the minimum (required × points per unit) and the points actually earned. */
  requiredPoints: number;
  actualPoints: number;
  state: RequirementState;
}

export interface MonitoringDay {
  date: IsoDate;
  status: DayStatus;
  totalPoints: number;
  /** Last submit of the day; null when the day was never filled. */
  enteredAt: string | null;
  completed: number;
  assigned: number;
}

export interface MonitoringPersonResponse {
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  person: MonitoringRow;
  summary: ProgressSummary;
  requirements: MonitoringRequirement[];
  /** Every task of the period, oldest day first. */
  cells: MonitoringCell[];
  days: MonitoringDay[];
}
