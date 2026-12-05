/** Roles from the lowest to the highest in the chain; ADMIN stands apart. */
export const ROLES = ['MEMBER', 'CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN', 'INSPECTOR'] as const;
export type Role = (typeof ROLES)[number];

export const DAY_STATUSES = ['NOT_FILLED', 'BELOW_MIN', 'MIN_MET', 'FULL_NORM'] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

export const PLAN_BLOCKS = ['DAILY_CHECK', 'WEEKLY_COUNT', 'WEEKLY_RESULT'] as const;
export type PlanBlock = (typeof PLAN_BLOCKS)[number];

/** Daily entry values are whole numbers in this range. */
export const ENTRY_VALUE_MIN = 0;
export const ENTRY_VALUE_MAX = 9999;

/** Weekly result texts are short. */
export const PLAN_TEXT_MAX = 60;

/** A team is one captain plus up to this many members. */
export const TEAM_MEMBERS_MAX = 5;

/** Own-day edits made offline before midnight are still accepted this long after it. */
export const DAILY_OFFLINE_GRACE_HOURS = 3;

/** Roles whose users keep a diary by default; the administrator and the inspector do not. */
export function tracksDailyByDefault(role: Role): boolean {
  return role === 'MEMBER' || role === 'CAPTAIN' || role === 'COACH' || role === 'HEAD_COACH';
}

/** Roles that see the results of the cleanliness checks of every team. */
export const CLEANLINESS_VIEWERS: readonly Role[] = [
  'INSPECTOR',
  'CAPTAIN',
  'COACH',
  'HEAD_COACH',
  'ADMIN',
];

/** Roles that may send notices to other people; a captain writes to the own team only. */
export const NOTICE_SENDERS: readonly Role[] = ['CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN'];

/** A notice text is short: it is read on a locked phone screen. */
export const NOTICE_TEXT_MAX = 500;

/** The highest scale a cleanliness category may have. */
export const CLEANLINESS_SCALE_MAX = 100;

/** Password hashing parameters (argon2id), shared by the API and the seed. */
export const PASSWORD_HASH_PARAMS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

/** Cookie names shared by the API (sets them) and the web proxy (reads the marker). */
export const AUTH_COOKIES = {
  access: 'cp_access',
  refresh: 'cp_refresh',
  /** Non-secret marker that a session exists; lets the web server route to /login early. */
  marker: 'cp_auth',
} as const;

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MINUTES = 15;
