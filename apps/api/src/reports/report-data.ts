import {
  type DayStatus,
  type IsoDate,
  type PlanBlock,
  type ReportPeriod,
  type Role,
} from '@club/shared';

export interface ReportTeam {
  id: string;
  name: string;
  coach: string | null;
  captain: string | null;
}

export interface ReportDay {
  status: DayStatus;
  points: number;
  /** Exercise id → value; only what was entered. */
  values: Map<string, number>;
  /** Who entered the day when it was not its owner. */
  enteredBy: string | null;
}

export interface ReportPerson {
  id: string;
  name: string;
  role: Role;
  /** null: a tracked user outside any team. */
  teamId: string | null;
  /** Days that have a record; a counted day without one is "not filled". */
  days: Map<IsoDate, ReportDay>;
}

export interface ReportPlan {
  teamId: string;
  weekStart: IsoDate;
  /** `${planItemId}|${date}` → done. No key means "not marked". */
  checks: Map<string, boolean>;
  counts: Map<string, number>;
  texts: Map<string, string>;
}

/** Everything a report shows, already limited to what the viewer may see. */
export interface ReportData {
  clubName: string;
  period: ReportPeriod;
  from: IsoDate;
  to: IsoDate;
  /** Every date of the period, including the ones that have not come yet. */
  dates: IsoDate[];
  /** The last date that counts: the end of the period or today, whichever is earlier. */
  countedTo: IsoDate;
  generatedAt: string;
  fullNormEnabled: boolean;
  teams: ReportTeam[];
  /** Sorted by team, the captain first. */
  people: ReportPerson[];
  exercises: Array<{
    id: string;
    sortOrder: number;
    code: string;
    label: string;
    minValue: number;
    pointsPerUnit: number;
    fullValue: number | null;
    isActive: boolean;
  }>;
  planItems: Array<{ id: string; code: string; label: string; block: PlanBlock }>;
  /** Mondays of the weeks that overlap the period. */
  weeks: IsoDate[];
  plans: ReportPlan[];
}
