/**
 * Contracts of the REST API (/api/v1): request schemas (zod) and response types.
 * The API validates with these schemas; the web client is typed by them.
 */
import { z } from 'zod';
import { isIsoDate, type IsoDate } from './dates';
import {
  CLEANLINESS_SCALE_MAX,
  type DayStatus,
  ENTRY_VALUE_MAX,
  ENTRY_VALUE_MIN,
  type PlanBlock,
  PLAN_BLOCKS,
  NOTICE_TEXT_MAX,
  PLAN_TEXT_MAX,
  type Role,
  ROLES,
} from './domain';
import { type ClubSettings } from './settings';

export const isoDateSchema = z.string().refine(isIsoDate, 'Expected a date YYYY-MM-DD');
const idSchema = z.uuid();
const nameSchema = z.string().trim().min(1).max(60);

// ---------- Errors ----------

export const API_ERROR_CODES = [
  'VALIDATION',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'LOGIN_LOCKED',
  'FORBIDDEN',
  'NOT_FOUND',
  'DAY_CLOSED',
  'DATE_IN_FUTURE',
  'WEEK_CLOSED',
  'UNKNOWN_EXERCISE',
  'UNKNOWN_PLAN_ITEM',
  'TEAM_FULL',
  'TEAM_HAS_CAPTAIN',
  'TEAM_NOT_EMPTY',
  'TEAM_HAS_PLANS',
  'HEAD_COACH_EXISTS',
  'INVALID_ASSIGNMENT',
  'DUPLICATE_CODE',
  'LOGIN_TAKEN',
  'USER_NOT_DISABLED',
  'COACH_HAS_TEAMS',
  'USER_HAS_RECORDS',
  'CANNOT_CHANGE_SELF',
  'PUSH_NOT_CONFIGURED',
  'NO_RECIPIENTS',
  'NOT_CHECK_DAY',
  'WEEK_ALREADY_CHECKED',
  'UNKNOWN_CATEGORY',
  'SCORE_OUT_OF_RANGE',
  'INTERNAL',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
  /** Seconds until a locked sign-in opens again. */
  retryAfter?: number;
  issues?: Array<{ path: string; message: string }>;
}

// ---------- Auth ----------

export const loginRequestSchema = z.object({
  login: z.string().trim().toLowerCase().min(1).max(40),
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export interface PersonRef {
  id: string;
  firstName: string;
  lastName: string;
}

export interface MeUser extends PersonRef {
  login: string;
  role: Role;
  tracksDaily: boolean;
  teamId: string | null;
  teamName: string | null;
}

export interface MeResponse {
  user: MeUser;
  club: {
    name: string;
    timeZone: string;
    today: IsoDate;
    serverTime: string;
    editDepthWeeks: number;
    reminderFirstTime: string;
  };
  push: { publicKey: string | null };
  /** Notices not read yet. */
  unreadNotices: number;
}

export interface ClubPublicInfo {
  name: string;
}

// ---------- Dictionaries ----------

export interface ExerciseDto {
  id: string;
  code: string;
  label: string;
  minValue: number;
  pointsPerUnit: number;
  fullValue: number | null;
  sortOrder: number;
  isActive: boolean;
}

export interface PlanItemDto {
  id: string;
  code: string;
  label: string;
  block: PlanBlock;
  sortOrder: number;
  isActive: boolean;
}

// ---------- Daily ----------

export interface DayRowDto {
  exerciseId: string;
  code: string;
  label: string;
  sortOrder: number;
  isActive: boolean;
  /** Parameters in force for this day: the stored snapshot, or the dictionary for new values. */
  minValue: number;
  pointsPerUnit: number;
  fullValue: number | null;
  value: number;
  points: number;
  enteredBy: PersonRef | null;
  enteredAt: string | null;
}

export interface DayDto {
  user: PersonRef;
  date: IsoDate;
  status: DayStatus;
  totalPoints: number;
  minReachedCount: number;
  activeCount: number;
  fullNormEnabled: boolean;
  rows: DayRowDto[];
  /** Whether the current viewer may change this day right now. */
  editable: boolean;
  /** Some value of the day was entered by someone other than its owner. */
  enteredByOther: boolean;
  updatedAt: string | null;
}

/** Seven days Monday–Sunday of one user: the weekly table of the diary. */
export interface WeekDto {
  user: PersonRef;
  weekStart: IsoDate;
  dates: IsoDate[];
  today: IsoDate;
  /** One entry per date, Monday first; future dates are empty and not editable. */
  days: DayDto[];
}

export const saveDayRequestSchema = z.object({
  values: z
    .array(
      z.object({
        exerciseId: idSchema,
        value: z.number().int().min(ENTRY_VALUE_MIN).max(ENTRY_VALUE_MAX),
      }),
    )
    .max(100),
  /** When the change was made on the device (for edits queued offline before midnight). */
  clientChangedAt: z.iso.datetime({ offset: true }).optional(),
});
export type SaveDayRequest = z.infer<typeof saveDayRequestSchema>;

export interface DaySummaryDto {
  date: IsoDate;
  status: DayStatus;
  totalPoints: number;
  enteredByOther: boolean;
}

export const dailyRangeQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((q) => q.from <= q.to, 'from must not be after to');

export interface DailyRangeResponse {
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  /** Only days that have a record; other past days are "not filled". */
  days: DaySummaryDto[];
}

// ---------- Team (captain) ----------

export interface TeamMemberDto extends PersonRef {
  role: Role;
  isCaptain: boolean;
  today: { status: DayStatus; totalPoints: number };
  last7: Array<{ date: IsoDate; status: DayStatus }>;
}

export interface TeamResponse {
  team: { id: string; name: string };
  /** The coach the team belongs to; null when none is assigned. */
  coach: PersonRef | null;
  today: IsoDate;
  /** Earliest date the captain may still fill in. */
  editFrom: IsoDate;
  members: TeamMemberDto[];
}

// ---------- Weekly plan ----------

export interface PlanCheckDto {
  planItemId: string;
  date: IsoDate;
  done: boolean;
}

export interface PlanValueDto {
  planItemId: string;
  count: number | null;
  text: string | null;
}

export interface PlanDto {
  team: { id: string; name: string };
  weekStart: IsoDate;
  dates: IsoDate[];
  today: IsoDate;
  editable: boolean;
  items: PlanItemDto[];
  checks: PlanCheckDto[];
  values: PlanValueDto[];
}

export const planQuerySchema = z.object({ teamId: idSchema.optional() });

export const savePlanRequestSchema = z.object({
  /** done: true = done, false = not done, null = clear the mark. */
  checks: z
    .array(z.object({ planItemId: idSchema, date: isoDateSchema, done: z.boolean().nullable() }))
    .max(200)
    .default([]),
  values: z
    .array(
      z.object({
        planItemId: idSchema,
        count: z.number().int().min(0).max(ENTRY_VALUE_MAX).nullable().optional(),
        text: z.string().trim().max(PLAN_TEXT_MAX).nullable().optional(),
      }),
    )
    .max(50)
    .default([]),
});
export type SavePlanRequest = z.input<typeof savePlanRequestSchema>;

export interface TeamListItemDto {
  id: string;
  name: string;
  coach: PersonRef | null;
  captain: PersonRef | null;
}

// ---------- Overview ----------

export type StatusCounts = Record<DayStatus, number>;

export interface OverviewPersonDto extends PersonRef {
  role: Role;
  status: DayStatus;
  totalPoints: number;
  teamId: string | null;
}

export interface OverviewTeamDto {
  id: string;
  name: string;
  coachId: string | null;
  captain: PersonRef | null;
  counts: StatusCounts;
  members: OverviewPersonDto[];
}

export interface OverviewCoachDto extends PersonRef {
  counts: StatusCounts;
  teamIds: string[];
}

export const overviewQuerySchema = z.object({
  date: isoDateSchema.optional(),
  coachId: idSchema.optional(),
  teamId: idSchema.optional(),
});

export interface OverviewResponse {
  date: IsoDate;
  today: IsoDate;
  fullNormEnabled: boolean;
  counts: StatusCounts;
  /** Coach level, for the head coach and the administrator. */
  coaches: OverviewCoachDto[] | null;
  teams: OverviewTeamDto[];
  /** Tracked users outside any team (administrator and head coach only). */
  unassigned: OverviewPersonDto[];
}

// ---------- Reports ----------

export const REPORT_PERIODS = ['week', 'month'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const REPORT_LOCALES = ['ky', 'ru', 'en'] as const;
export type ReportLocale = (typeof REPORT_LOCALES)[number];

/** `date` is any day of the wanted week or month; today when omitted. */
export const reportQuerySchema = z.object({
  period: z.enum(REPORT_PERIODS),
  date: isoDateSchema.optional(),
  locale: z.enum(REPORT_LOCALES).default('ky'),
});

export interface ReportQuery {
  period: ReportPeriod;
  date?: IsoDate;
  locale?: ReportLocale;
}

// ---------- Admin: users ----------

export const roleSchema = z.enum(ROLES);

export interface AdminUserDto extends PersonRef {
  login: string;
  role: Role;
  tracksDaily: boolean;
  isActive: boolean;
  team: { id: string; name: string } | null;
  createdAt: string;
}

export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  role: roleSchema.optional(),
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

/** A password chosen by the administrator or the captain: 8 to 128 characters, kept as typed. */
export const customPasswordSchema = z.string().min(8).max(128);

export const resetPasswordRequestSchema = z.object({
  /** Optional: when omitted a random password is issued. */
  password: customPasswordSchema.optional(),
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

/** Own login chosen on creation: latin letters, digits, dot, dash, underscore. */
export const customLoginSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,40}$/);

export const createUserRequestSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  /** Optional: when omitted the login is generated from the last name. */
  login: customLoginSchema.optional(),
  password: customPasswordSchema.optional(),
  role: roleSchema,
  teamId: idSchema.nullable().optional(),
  tracksDaily: z.boolean().optional(),
});
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

/**
 * A coach or head coach adds a person within their rights:
 * member (into a team), captain (a new team is created for them), coach (head coach only).
 */
export const manageCreateUserRequestSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  login: customLoginSchema.optional(),
  password: customPasswordSchema.optional(),
  role: z.enum(['MEMBER', 'CAPTAIN', 'COACH']),
  /** Member: the team to join. */
  teamId: idSchema.optional(),
  /** Captain created by the head coach: the coach the new team belongs to. */
  coachId: idSchema.optional(),
  /** Captain: name of the new team (defaults to the last name). */
  teamName: z.string().trim().min(1).max(60).optional(),
});
export type ManageCreateUserRequest = z.infer<typeof manageCreateUserRequestSchema>;

/**
 * Re-linking: a member to a captain (`captainId`) or a captain to a coach (`coachId`).
 * Head coach: any member and captain. Coach: only members between own captains.
 */
export const manageAssignRequestSchema = z.object({
  captainId: idSchema.optional(),
  coachId: idSchema.optional(),
});
export type ManageAssignRequest = z.infer<typeof manageAssignRequestSchema>;

/** A captain adds a member to their own team: only the name, the rest is fixed. */
export const createMemberRequestSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  login: customLoginSchema.optional(),
  password: customPasswordSchema.optional(),
});
export type CreateMemberRequest = z.infer<typeof createMemberRequestSchema>;

export const updateUserRequestSchema = z.object({
  firstName: nameSchema.optional(),
  lastName: nameSchema.optional(),
  role: roleSchema.optional(),
  teamId: idSchema.nullable().optional(),
  tracksDaily: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

/** Issued once: the password is never shown again. */
export interface IssuedCredentials {
  login: string;
  password: string;
}

export interface CreateUserResponse {
  user: AdminUserDto;
  credentials: IssuedCredentials;
}

// ---------- Admin: teams and structure ----------

export interface AdminTeamDto {
  id: string;
  name: string;
  coach: PersonRef | null;
  captain: PersonRef | null;
  memberCount: number;
}

export const createTeamRequestSchema = z.object({
  name: nameSchema,
  coachId: idSchema.nullable().optional(),
});

export const updateTeamRequestSchema = z.object({
  name: nameSchema.optional(),
  coachId: idSchema.nullable().optional(),
});

export interface StructurePersonDto extends PersonRef {
  login: string;
  role: Role;
  isActive: boolean;
}

export interface StructureTeamDto {
  id: string;
  name: string;
  captain: StructurePersonDto | null;
  members: StructurePersonDto[];
}

export interface StructureCoachDto extends StructurePersonDto {
  teams: StructureTeamDto[];
}

export interface StructureResponse {
  headCoach: StructurePersonDto | null;
  coaches: StructureCoachDto[];
  /** Teams without a coach. */
  unassignedTeams: StructureTeamDto[];
  /** Members and captains without a team. */
  unassignedPeople: StructurePersonDto[];
}

// ---------- Admin: dictionaries and settings ----------

const codeSchema = z.string().trim().min(1).max(12);
const labelSchema = z.string().trim().min(1).max(80);

export const createExerciseRequestSchema = z.object({
  code: codeSchema,
  label: labelSchema,
  minValue: z.number().int().min(0).max(ENTRY_VALUE_MAX),
  pointsPerUnit: z.number().int().min(0).max(1000),
  fullValue: z.number().int().min(0).max(ENTRY_VALUE_MAX).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  isActive: z.boolean().optional(),
});
export const updateExerciseRequestSchema = createExerciseRequestSchema.partial();
export type CreateExerciseRequest = z.infer<typeof createExerciseRequestSchema>;
export type UpdateExerciseRequest = z.infer<typeof updateExerciseRequestSchema>;

export const createPlanItemRequestSchema = z.object({
  code: codeSchema,
  label: labelSchema,
  block: z.enum(PLAN_BLOCKS),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  isActive: z.boolean().optional(),
});
export const updatePlanItemRequestSchema = createPlanItemRequestSchema.partial();
export type CreatePlanItemRequest = z.infer<typeof createPlanItemRequestSchema>;
export type UpdatePlanItemRequest = z.infer<typeof updatePlanItemRequestSchema>;

export type SettingsResponse = ClubSettings;

// ---------- Push ----------

export const pushSubscriptionRequestSchema = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  locale: z.enum(REPORT_LOCALES).default('ky'),
});
export type PushSubscriptionRequest = z.input<typeof pushSubscriptionRequestSchema>;

export const pushUnsubscribeRequestSchema = z.object({ endpoint: z.url().max(1000) });

/** Payload of a reminder; the text is neutral (visible on a locked screen). */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

// ---------- People (coaches and the head coach) ----------

export const peopleSearchQuerySchema = z.object({ q: z.string().trim().min(1).max(60) });

export interface PersonCardDto extends PersonRef {
  role: Role;
  tracksDaily: boolean;
  team: { id: string; name: string } | null;
}

export interface PeopleSearchResponse {
  people: PersonCardDto[];
  teams: Array<{ id: string; name: string; captain: PersonRef | null }>;
}

// ---------- Notices ----------

export const NOTICE_AUDIENCES = [
  'all',
  'coaches',
  'captains',
  'members',
  'teams',
  'people',
] as const;
export type NoticeAudienceKind = (typeof NOTICE_AUDIENCES)[number];

export const sendNoticeRequestSchema = z
  .object({
    audience: z.enum(NOTICE_AUDIENCES),
    teamIds: z.array(idSchema).max(200).optional(),
    userIds: z.array(idSchema).max(500).optional(),
    body: z.string().trim().min(1).max(NOTICE_TEXT_MAX),
  })
  .refine((r) => r.audience !== 'teams' || (r.teamIds?.length ?? 0) > 0, {
    message: 'Choose at least one team',
    path: ['teamIds'],
  })
  .refine((r) => r.audience !== 'people' || (r.userIds?.length ?? 0) > 0, {
    message: 'Choose at least one person',
    path: ['userIds'],
  });
export type SendNoticeRequest = z.infer<typeof sendNoticeRequestSchema>;

export interface SendNoticeResponse {
  id: string;
  recipients: number;
  /** Devices that accepted the push; people without one see it in the portal. */
  delivered: number;
}

export interface NoticeDto {
  id: string;
  sender: PersonRef & { role: Role };
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface NoticesResponse {
  notices: NoticeDto[];
  unread: number;
}

export interface SentNoticeDto {
  id: string;
  body: string;
  createdAt: string;
  audience: NoticeAudienceKind;
  recipients: number;
  read: number;
}

/** Whom the sender may write to. */
export interface NoticeAudienceResponse {
  kinds: NoticeAudienceKind[];
  teams: Array<{ id: string; name: string; captain: PersonRef | null }>;
  people: PersonCardDto[];
}

// ---------- Cleanliness ("Тазалык") ----------

export interface CleanlinessCategoryDto {
  id: string;
  label: string;
  /** The room the item belongs to; null = no group. */
  section: string | null;
  maxScore: number;
  sortOrder: number;
  isActive: boolean;
}

export const createCleanlinessCategorySchema = z.object({
  label: labelSchema,
  section: z.string().trim().min(1).max(60).nullable().optional(),
  maxScore: z.number().int().min(1).max(CLEANLINESS_SCALE_MAX),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  isActive: z.boolean().optional(),
});
export const updateCleanlinessCategorySchema = createCleanlinessCategorySchema.partial();
export type CreateCleanlinessCategoryRequest = z.infer<typeof createCleanlinessCategorySchema>;
export type UpdateCleanlinessCategoryRequest = z.infer<typeof updateCleanlinessCategorySchema>;

export const cleanlinessQuerySchema = z.object({ weekStart: isoDateSchema.optional() });
export const cleanlinessTeamQuerySchema = z.object({ date: isoDateSchema.optional() });

export interface CleanlinessScoreDto {
  categoryId: string;
  score: number;
  maxScore: number;
}

export interface CleanlinessCheckDto {
  teamId: string;
  date: IsoDate;
  captain: PersonRef | null;
  inspector: PersonRef;
  scores: CleanlinessScoreDto[];
  total: number;
  max: number;
  /** Free-text feedback from the inspector for this visit; null = no comment. */
  comment: string | null;
  updatedAt: string;
}

export interface CleanlinessWeekResponse {
  weekStart: IsoDate;
  today: IsoDate;
  /** Check days of this week, Monday first. */
  dates: IsoDate[];
  /** Check days of the club: 1 = Monday … 7 = Sunday. */
  checkDays: number[];
  /** Categories in use: active ones and those scored this week. */
  categories: CleanlinessCategoryDto[];
  teams: Array<{ id: string; name: string; captain: PersonRef | null }>;
  checks: CleanlinessCheckDto[];
  /** Dates the viewer may score now (the inspector and the administrator). */
  editableDates: IsoDate[];
}

/** All checks of one team in a month: the table the inspector fills in on paper. */
export interface CleanlinessTeamResponse {
  team: { id: string; name: string; captain: PersonRef | null };
  /** First and last day of the month shown. */
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  categories: CleanlinessCategoryDto[];
  /** Checks of the month, oldest first. */
  checks: CleanlinessCheckDto[];
}

export const saveCleanlinessRequestSchema = z.object({
  scores: z
    .array(
      z.object({
        categoryId: idSchema,
        score: z.number().multipleOf(0.5).min(0).max(CLEANLINESS_SCALE_MAX),
      }),
    )
    .max(100),
  comment: z.string().trim().max(500).nullable().optional(),
});
export type SaveCleanlinessRequest = z.infer<typeof saveCleanlinessRequestSchema>;

// ---------- Rating and dashboard ----------

export const RATING_PERIODS = ['day', 'week', 'month', 'range'] as const;
export type RatingPeriod = (typeof RATING_PERIODS)[number];

/** The longest period the rating or the report may cover (about a year). */
export const RATING_RANGE_MAX_DAYS = 366;

export const ratingQuerySchema = z
  .object({
    period: z.enum(RATING_PERIODS).default('week'),
    date: isoDateSchema.optional(),
    /** Only for `range`: any dates, e.g. from the beginning of the season. */
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    /** Narrows the result to one team; it must be visible to the viewer. */
    teamId: idSchema.optional(),
  })
  .refine((q) => q.period !== 'range' || (q.from !== undefined && q.to !== undefined), {
    message: 'A range needs both dates',
    path: ['from'],
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    message: 'The start must not be after the end',
    path: ['from'],
  });
export type RatingQuery = z.infer<typeof ratingQuerySchema>;

/** Excel report of the performance for any period and, if wanted, one team. */
export const performanceReportQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    teamId: idSchema.optional(),
    locale: z.enum(REPORT_LOCALES).default('ky'),
  })
  .refine((q) => q.from <= q.to, {
    message: 'The start must not be after the end',
    path: ['from'],
  });
export type PerformanceReportQuery = z.infer<typeof performanceReportQuerySchema>;

export interface RatingPersonDto {
  id: string;
  firstName: string;
  lastName: string;
  login: string;
  role: Role;
  teamId: string | null;
  teamName: string | null;
  totalPoints: number;
  /** Average points per day of the period. */
  avgPoints: number;
  days: number;
  filledDays: number;
  /** Weeks (Wednesday…Tuesday) of the period; the minimum is weekly. */
  weeks: number;
  /** Weeks with the weekly minimum met. */
  minMetWeeks: number;
  /** Weeks with something entered but the minimum not met (yet, for the current week). */
  belowMinWeeks: number;
  /** Share of weeks with the minimum met, 0..100. */
  percent: number;
  rank: number;
}

export interface RatingCaptainDto extends RatingPersonDto {
  /** Average result of the team (captain included), 0..100. */
  teamPercent: number;
  /** Cleanliness grade of the inspector, 0..100; null when the team was not graded. */
  inspectorPercent: number | null;
  /** The final score by the club formula; the captain list is ranked by it. */
  finalScore: number;
}

export interface RatingTeamDto {
  id: string;
  name: string;
  coach: PersonRef | null;
  captain: PersonRef | null;
  people: number;
  totalPoints: number;
  percent: number;
  inspectorPercent: number | null;
  /** Points of the inspector and their maximum over the period; null when not graded. */
  inspectorScore: { total: number; max: number } | null;
  rank: number;
}

export interface RatingCoachDto extends PersonRef {
  login: string;
  teams: number;
  people: number;
  totalPoints: number;
  percent: number;
  rank: number;
}

export interface RatingTrendPoint {
  date: IsoDate;
  totalPoints: number;
  /** People who had met the weekly minimum by that day. */
  metCount: number;
}

export interface RatingResponse {
  period: RatingPeriod;
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  /** The weight of the team result in the captain's final score (0..100). */
  teamWeight: number;
  summary: {
    people: number;
    totalPoints: number;
    avgPoints: number;
    percent: number;
    best: RatingPersonDto | null;
    worst: RatingPersonDto | null;
  };
  /** Participants only (captains are in `captains`). */
  participants: RatingPersonDto[];
  /** Everyone who keeps a diary in the scope, captains included; used by the Excel totals. */
  everyone: RatingPersonDto[];
  captains: RatingCaptainDto[];
  teams: RatingTeamDto[];
  /** The head coach of the club; every coach stands under them. Null for a member. */
  headCoach: PersonRef | null;
  /** Coach level: only for the head coach and the administrator. */
  coaches: RatingCoachDto[] | null;
  trend: RatingTrendPoint[];
}
