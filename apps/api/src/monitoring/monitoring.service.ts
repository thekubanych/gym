import { Injectable } from '@nestjs/common';
import { type Prisma } from '@club/db';
import {
  dateRange,
  daysBetween,
  type IsoDate,
  isoDateToUtcDate,
  MONITORING_MAX_DAYS,
  type MonitoringExportQuery,
  type MonitoringExerciseLeader,
  type MonitoringOverview,
  type MonitoringPersonResponse,
  type MonitoringQuery,
  type MonitoringRow,
  type MonitoringTeamResponse,
  type MonitoringTeamSummary,
  type DayStatus,
  utcDateToIsoDate,
  weekStartOf,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { badRequest, notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { type Analysis, analyze, combine, type ExerciseInfo, type LogInfo } from './analysis';

const person = { id: true, firstName: true, lastName: true } as const;

const userSelect = {
  ...person,
  login: true,
  role: true,
  teamId: true,
  createdAt: true,
  team: {
    select: {
      id: true,
      name: true,
      captain: { select: person },
      coach: { select: person },
    },
  },
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

export interface MonitoredPerson {
  row: MonitoringRow;
  analysis: Analysis;
}

export interface MonitoringExportData {
  from: IsoDate;
  to: IsoDate;
  today: IsoDate;
  people: MonitoredPerson[];
}

/**
 * Monitoring of progress: every number is counted from the real records of the diary
 * (DailyLog + DailyEntry) and the exercise dictionary. Scope follows the usual rules:
 * a captain — own team, a coach — teams of own captains, head coach and administrator — all.
 */
@Injectable()
export class MonitoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
  ) {}

  private async window(query: MonitoringQuery) {
    const today = await this.settings.today();
    const from = query.from ?? weekStartOf(today);
    const requestedTo = query.to ?? today;
    if (daysBetween(from, requestedTo) >= MONITORING_MAX_DAYS) {
      throw badRequest('VALIDATION', 'The period is too long');
    }
    // The future is not counted: nobody is late for a day that has not come.
    const to = requestedTo < today ? requestedTo : today;
    return { from, to, today, dates: from <= to ? dateRange(from, to) : [] };
  }

  private async analyses(
    users: UserRow[],
    w: { from: IsoDate; to: IsoDate; today: IsoDate; dates: IsoDate[] },
  ): Promise<MonitoredPerson[]> {
    if (users.length === 0) return [];
    const [exerciseRows, logRows] = await Promise.all([
      this.prisma.exercise.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] }),
      w.dates.length === 0
        ? []
        : this.prisma.dailyLog.findMany({
            where: {
              userId: { in: users.map((u) => u.id) },
              date: { gte: isoDateToUtcDate(w.from), lte: isoDateToUtcDate(w.to) },
            },
            include: { entries: { include: { enteredBy: { select: person } } } },
          }),
    ]);
    const exercises: ExerciseInfo[] = exerciseRows.map((e) => ({
      id: e.id,
      code: e.code,
      label: e.label,
      minValue: e.minValue,
      pointsPerUnit: e.pointsPerUnit,
      isActive: e.isActive,
      createdOn: utcDateToIsoDate(e.createdAt),
    }));
    const byUser = new Map<string, LogInfo[]>();
    for (const l of logRows) {
      const list = byUser.get(l.userId) ?? [];
      list.push({
        date: utcDateToIsoDate(l.date),
        status: l.status as DayStatus,
        totalPoints: l.totalPoints,
        updatedAt: l.updatedAt,
        entries: l.entries.map((e) => ({
          exerciseId: e.exerciseId,
          value: e.value,
          points: e.points,
          minValueSnapshot: e.minValueSnapshot,
          pointsPerUnitSnapshot: e.pointsPerUnitSnapshot,
          enteredAt: e.enteredAt,
          enteredBy: e.enteredBy,
        })),
      });
      byUser.set(l.userId, list);
    }
    return users.map((u) => {
      const analysis = analyze(
        { createdOn: utcDateToIsoDate(u.createdAt) },
        exercises,
        byUser.get(u.id) ?? [],
        w.dates,
        w.today,
      );
      const row: MonitoringRow = {
        ...analysis.summary,
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        login: u.login,
        role: u.role,
        teamId: u.teamId,
        teamName: u.team?.name ?? null,
        captain: u.team?.captain ?? null,
        coach: u.team?.coach ?? null,
      };
      return { row, analysis };
    });
  }

  private teamUsers(teamIds: string[] | null): Promise<UserRow[]> {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        tracksDaily: true,
        role: { in: ['MEMBER', 'CAPTAIN'] },
        ...(teamIds === null ? { teamId: { not: null } } : { teamId: { in: teamIds } }),
      },
      select: userSelect,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  }

  private trainers(): Promise<UserRow[]> {
    return this.prisma.user.findMany({
      where: { isActive: true, tracksDaily: true, role: 'COACH' },
      select: userSelect,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  }

  private canSeeTrainers(viewer: AuthUser): boolean {
    return viewer.role === 'HEAD_COACH' || viewer.role === 'ADMIN';
  }

  async overview(viewer: AuthUser, query: MonitoringQuery): Promise<MonitoringOverview> {
    const w = await this.window(query);
    const scope = await this.access.visibleTeamIds(viewer);
    const [teams, users, trainerUsers, exercises] = await Promise.all([
      this.prisma.team.findMany({
        where: scope === null ? {} : { id: { in: scope } },
        select: {
          id: true,
          name: true,
          captain: { select: person },
          coach: { select: person },
        },
        orderBy: { name: 'asc' },
      }),
      this.teamUsers(scope),
      this.canSeeTrainers(viewer) ? this.trainers() : Promise.resolve(null),
      this.prisma.exercise.findMany({
        select: { id: true, code: true, label: true, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      }),
    ]);
    const people = await this.analyses(users, w);
    const trainers = trainerUsers ? (await this.analyses(trainerUsers, w)).map((p) => p.row) : null;
    const bestByExercise = new Map<
      string,
      { points: number; leaders: MonitoringExerciseLeader['leaders'] }
    >();
    const teamsByExercise = new Map<
      string,
      Map<string, { teamId: string; teamName: string; value: number; points: number }>
    >();
    for (const { row, analysis } of people) {
      for (const requirement of analysis.requirements) {
        if (row.teamId && row.teamName) {
          const teams = teamsByExercise.get(requirement.exerciseId) ?? new Map();
          const team = teams.get(row.teamId) ?? {
            teamId: row.teamId,
            teamName: row.teamName,
            value: 0,
            points: 0,
          };
          team.value += requirement.actual;
          team.points += requirement.actualPoints;
          teams.set(row.teamId, team);
          teamsByExercise.set(requirement.exerciseId, teams);
        }
        if (requirement.actualPoints <= 0) continue;
        const best = bestByExercise.get(requirement.exerciseId);
        const leader = {
          id: row.id,
          firstName: row.firstName,
          lastName: row.lastName,
          role: row.role,
          teamName: row.teamName,
        };
        if (!best || requirement.actualPoints > best.points) {
          bestByExercise.set(requirement.exerciseId, {
            points: requirement.actualPoints,
            leaders: [leader],
          });
        } else if (requirement.actualPoints === best.points) {
          best.leaders.push(leader);
        }
      }
    }
    const exerciseLeaders: MonitoringExerciseLeader[] = exercises
      .filter(
        (exercise) =>
          exercise.isActive ||
          bestByExercise.has(exercise.id) ||
          teamsByExercise.has(exercise.id),
      )
      .map((exercise) => {
        const best = bestByExercise.get(exercise.id);
        return {
          exerciseId: exercise.id,
          code: exercise.code,
          label: exercise.label,
          points: best?.points ?? 0,
          teams: [...(teamsByExercise.get(exercise.id)?.values() ?? [])].sort(
            (a, b) => b.points - a.points || b.value - a.value || a.teamName.localeCompare(b.teamName),
          ),
          leaders: best?.leaders ?? [],
        };
      });
    const summaries: MonitoringTeamSummary[] = teams.map((t) => {
      const own = people.filter((p) => p.row.teamId === t.id).map((p) => p.row);
      return {
        ...combine(own),
        id: t.id,
        name: t.name,
        coach: t.coach,
        captain: t.captain,
        people: own.length,
      };
    });
    return {
      from: w.from,
      to: w.to,
      today: w.today,
      total: combine(people.map((p) => p.row)),
      teams: summaries,
      exerciseLeaders,
      trainers,
    };
  }

  async team(
    viewer: AuthUser,
    teamId: string,
    query: MonitoringQuery,
  ): Promise<MonitoringTeamResponse> {
    await this.access.assertTeamVisible(viewer, teamId);
    const w = await this.window(query);
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, name: true, captain: { select: person }, coach: { select: person } },
    });
    if (!team) throw notFound();
    const people = await this.analyses(await this.teamUsers([teamId]), w);
    // The captain first, then the participants by name.
    const rows = people
      .map((p) => p.row)
      .sort((a, b) => (a.role === b.role ? 0 : a.role === 'CAPTAIN' ? -1 : 1));
    return { from: w.from, to: w.to, today: w.today, team, total: combine(rows), rows };
  }

  async person(
    viewer: AuthUser,
    userId: string,
    query: MonitoringQuery,
  ): Promise<MonitoringPersonResponse> {
    await this.access.visibleUser(viewer, userId);
    const w = await this.window(query);
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: userSelect });
    if (!user) throw notFound();
    const [one] = await this.analyses([user], w);
    return {
      from: w.from,
      to: w.to,
      today: w.today,
      person: one!.row,
      summary: one!.analysis.summary,
      requirements: one!.analysis.requirements,
      cells: one!.analysis.cells,
      days: one!.analysis.days,
    };
  }

  /** The people of an export, within the viewer's scope (404 outside it). */
  async exportData(viewer: AuthUser, q: MonitoringExportQuery): Promise<MonitoringExportData> {
    const w = await this.window(q);
    let users: UserRow[];
    if (q.scope === 'person') {
      await this.access.visibleUser(viewer, q.id!);
      users = await this.prisma.user.findMany({ where: { id: q.id }, select: userSelect });
    } else if (q.scope === 'team') {
      await this.access.assertTeamVisible(viewer, q.id!);
      users = await this.teamUsers([q.id!]);
    } else if (q.scope === 'coach') {
      // A trainer's teams: the head coach and the administrator, or the trainer themself.
      if (!this.canSeeTrainers(viewer) && viewer.id !== q.id) throw notFound();
      const coach = await this.prisma.user.findFirst({
        where: { id: q.id, role: 'COACH' },
        select: { id: true },
      });
      if (!coach) throw notFound();
      const teams = await this.prisma.team.findMany({
        where: { coachId: coach.id },
        select: { id: true },
      });
      users = await this.teamUsers(teams.map((t) => t.id));
    } else {
      users = await this.teamUsers(await this.access.visibleTeamIds(viewer));
      if (this.canSeeTrainers(viewer)) users = [...users, ...(await this.trainers())];
    }
    return { from: w.from, to: w.to, today: w.today, people: await this.analyses(users, w) };
  }
}
