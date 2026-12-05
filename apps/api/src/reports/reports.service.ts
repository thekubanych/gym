import { Injectable } from '@nestjs/common';
import {
  addDays,
  dateRange,
  type DayStatus,
  type IsoDate,
  isoDateToUtcDate,
  monthBounds,
  type ReportPeriod,
  timeInTimeZone,
  todayInTimeZone,
  utcDateToIsoDate,
  weekStartOf,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { badRequest } from '../common/api-error';
import { ClockService } from '../common/clock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { type ReportData, type ReportPerson, type ReportPlan } from './report-data';

const person = { id: true, firstName: true, lastName: true } as const;

function fullName(p: { firstName: string; lastName: string }): string {
  return `${p.lastName} ${p.firstName}`;
}

function formatDate(date: IsoDate): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

/** Bounds of the week (Monday to Sunday) or the calendar month that contains `date`. */
export function reportBounds(period: ReportPeriod, date: IsoDate): { from: IsoDate; to: IsoDate } {
  if (period === 'month') return monthBounds(date);
  const from = weekStartOf(date);
  return { from, to: addDays(from, 6) };
}

/**
 * Collects a weekly or monthly report within the viewer's scope:
 * captain — own team, coach — teams of own captains, head coach and administrator — the club.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
    private readonly clock: ClockService,
  ) {}

  async collect(
    viewer: AuthUser,
    query: { period: ReportPeriod; date?: IsoDate },
  ): Promise<ReportData> {
    const settings = await this.settings.get();
    const now = this.clock.now();
    const today = todayInTimeZone(settings.timeZone, now);
    const { from, to } = reportBounds(query.period, query.date ?? today);
    if (from > today) throw badRequest('VALIDATION', 'The period has not started yet');
    const countedTo = to < today ? to : today;

    const wholeClub = viewer.role === 'ADMIN' || viewer.role === 'HEAD_COACH';
    const teamIds = await this.access.visibleTeamIds(viewer);
    const teams = await this.prisma.team.findMany({
      where: teamIds === null ? {} : { id: { in: teamIds } },
      select: {
        id: true,
        name: true,
        captainId: true,
        coach: { select: person },
        captain: { select: person },
      },
      orderBy: { name: 'asc' },
    });
    const teamOrder = new Map(teams.map((t, i) => [t.id, i]));
    const captainIds = new Set(teams.map((t) => t.captainId));

    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        tracksDaily: true,
        OR: [{ teamId: { in: teams.map((t) => t.id) } }, ...(wholeClub ? [{ teamId: null }] : [])],
      },
      select: { ...person, role: true, teamId: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    // By team, the captain first; people outside any team go last.
    const rank = (teamId: string | null) =>
      teamId === null ? teams.length : (teamOrder.get(teamId) ?? teams.length);
    users.sort(
      (a, b) =>
        rank(a.teamId) - rank(b.teamId) ||
        Number(captainIds.has(b.id)) - Number(captainIds.has(a.id)),
    );

    const logs = await this.prisma.dailyLog.findMany({
      where: {
        userId: { in: users.map((u) => u.id) },
        date: { gte: isoDateToUtcDate(from), lte: isoDateToUtcDate(countedTo) },
      },
      select: {
        userId: true,
        date: true,
        status: true,
        totalPoints: true,
        entries: { select: { exerciseId: true, value: true, enteredById: true } },
      },
    });

    const otherAuthorIds = new Set<string>();
    for (const log of logs) {
      for (const e of log.entries)
        if (e.enteredById !== log.userId) otherAuthorIds.add(e.enteredById);
    }
    const authors = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: [...otherAuthorIds] } },
          select: person,
        })
      ).map((u) => [u.id, fullName(u)]),
    );

    const people = new Map<string, ReportPerson>(
      users.map((u) => [
        u.id,
        { id: u.id, name: fullName(u), role: u.role, teamId: u.teamId, days: new Map() },
      ]),
    );
    const usedExerciseIds = new Set<string>();
    let fullNormSeen = false;
    for (const log of logs) {
      const other = log.entries.find((e) => e.enteredById !== log.userId);
      for (const e of log.entries) usedExerciseIds.add(e.exerciseId);
      if (log.status === 'FULL_NORM') fullNormSeen = true;
      people.get(log.userId)?.days.set(utcDateToIsoDate(log.date), {
        status: log.status as DayStatus,
        points: log.totalPoints,
        values: new Map(log.entries.map((e) => [e.exerciseId, e.value])),
        enteredBy: other ? (authors.get(other.enteredById) ?? null) : null,
      });
    }

    const exercises = await this.prisma.exercise.findMany({
      where: { OR: [{ isActive: true }, { id: { in: [...usedExerciseIds] } }] },
      select: {
        id: true,
        sortOrder: true,
        code: true,
        label: true,
        minValue: true,
        pointsPerUnit: true,
        fullValue: true,
        isActive: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    const fullNormEnabled =
      fullNormSeen || exercises.some((e) => e.isActive && e.fullValue !== null);

    // Plans of the weeks that overlap the period and have already begun.
    const weeks: IsoDate[] = [];
    for (let w = weekStartOf(from); w <= to && w <= today; w = addDays(w, 7)) weeks.push(w);
    const planRows = await this.prisma.weeklyPlan.findMany({
      where: {
        teamId: { in: teams.map((t) => t.id) },
        weekStart: { in: weeks.map(isoDateToUtcDate) },
      },
      include: { checks: true, values: true },
    });
    const usedPlanItemIds = new Set<string>();
    const plans: ReportPlan[] = planRows.map((p) => {
      const plan: ReportPlan = {
        teamId: p.teamId,
        weekStart: utcDateToIsoDate(p.weekStart),
        checks: new Map(),
        counts: new Map(),
        texts: new Map(),
      };
      for (const c of p.checks) {
        usedPlanItemIds.add(c.planItemId);
        plan.checks.set(`${c.planItemId}|${utcDateToIsoDate(c.date)}`, c.done);
      }
      for (const v of p.values) {
        if (v.count !== null) plan.counts.set(v.planItemId, v.count);
        if (v.text) plan.texts.set(v.planItemId, v.text);
        if (v.count !== null || v.text) usedPlanItemIds.add(v.planItemId);
      }
      return plan;
    });
    const planItems = await this.prisma.planItem.findMany({
      where: { OR: [{ isActive: true }, { id: { in: [...usedPlanItemIds] } }] },
      select: { id: true, code: true, label: true, block: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });

    return {
      clubName: settings.clubName,
      period: query.period,
      from,
      to,
      dates: dateRange(from, to),
      countedTo,
      generatedAt: `${formatDate(today)} ${timeInTimeZone(settings.timeZone, now)}`,
      fullNormEnabled,
      teams: teams.map((t) => ({
        id: t.id,
        name: t.name,
        coach: t.coach ? fullName(t.coach) : null,
        captain: t.captain ? fullName(t.captain) : null,
      })),
      people: [...people.values()],
      exercises: exercises.map((e) => ({
        id: e.id,
        sortOrder: e.sortOrder,
        code: e.code,
        label: e.label,
        minValue: e.minValue,
        pointsPerUnit: e.pointsPerUnit,
        fullValue: e.fullValue,
        isActive: e.isActive,
      })),
      planItems,
      weeks,
      plans,
    };
  }
}
