import { Injectable } from '@nestjs/common';
import {
  dateRange,
  type DayStatus,
  isoDateToUtcDate,
  type IsoDate,
  monthBounds,
  type RatingQuery,
  RATING_RANGE_MAX_DAYS,
  daysBetween,
  type RatingCaptainDto,
  type RatingCoachDto,
  type RatingPeriod,
  type RatingPersonDto,
  type RatingResponse,
  type RatingTeamDto,
  type RatingTrendPoint,
  utcDateToIsoDate,
  addDays,
  weekStartOf,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { badRequest } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const MET: DayStatus[] = ['MIN_MET', 'FULL_NORM'];

const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

/** Equal values share a place; the next place skips (1, 1, 3). */
function ranked<T>(items: T[], key: (item: T) => number[]): Array<T & { rank: number }> {
  const sorted = [...items].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i]! - ka[i]!;
    return 0;
  });
  return sorted.map((item, i) => {
    const prev = sorted[i - 1];
    const same = prev && key(prev).every((v, j) => v === key(item)[j]);
    const rank = same ? ((prev as unknown as { rank: number }).rank ?? i + 1) : i + 1;
    return Object.assign(item as object, { rank }) as T & { rank: number };
  });
}

function periodBounds(
  period: RatingPeriod,
  date: IsoDate,
  range?: { from?: IsoDate; to?: IsoDate },
): { from: IsoDate; to: IsoDate } {
  if (period === 'range') return { from: range?.from ?? date, to: range?.to ?? date };
  if (period === 'day') return { from: date, to: date };
  if (period === 'week') {
    const from = weekStartOf(date);
    return { from, to: addDays(from, 6) };
  }
  return monthBounds(date);
}

/**
 * Rating of people, teams and coaches for a day, week or month. The scope follows the usual
 * visibility rules: a member sees only themselves, a captain the own team, a coach the own
 * teams, the head coach and the administrator the whole club.
 */
@Injectable()
export class RatingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
  ) {}

  async get(viewer: AuthUser, query: RatingQuery): Promise<RatingResponse> {
    const settings = await this.settings.get();
    const today = await this.settings.today();
    const bounds = periodBounds(query.period, query.date ?? today, query);
    if (daysBetween(bounds.from, bounds.to) >= RATING_RANGE_MAX_DAYS) {
      throw badRequest('VALIDATION', 'The period is too long');
    }
    const from = bounds.from;
    const to = bounds.to < today ? bounds.to : today;
    const dates = from <= to ? dateRange(from, to) : [];
    const days = dates.length;

    const selfOnly = viewer.role === 'MEMBER';
    let teamIds = selfOnly ? [] : await this.access.visibleTeamIds(viewer);
    if (query.teamId) {
      // One team on request, but only if the viewer may see it at all (otherwise 404).
      await this.access.assertTeamVisible(viewer, query.teamId);
      teamIds = [query.teamId];
    }

    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        tracksDaily: true,
        role: { in: ['MEMBER', 'CAPTAIN'] },
        ...(selfOnly ? { id: viewer.id } : teamIds === null ? {} : { teamId: { in: teamIds } }),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        login: true,
        role: true,
        teamId: true,
        team: { select: { name: true } },
      },
    });
    const teams = selfOnly
      ? []
      : await this.prisma.team.findMany({
          where: teamIds === null ? {} : { id: { in: teamIds } },
          include: {
            coach: { select: { id: true, firstName: true, lastName: true, login: true } },
            captain: { select: { id: true, firstName: true, lastName: true } },
          },
        });

    const headCoach = selfOnly
      ? null
      : await this.prisma.user.findFirst({
          where: { role: 'HEAD_COACH', isActive: true },
          select: { id: true, firstName: true, lastName: true },
          orderBy: { createdAt: 'asc' },
        });

    const logs =
      days === 0 || users.length === 0
        ? []
        : await this.prisma.dailyLog.findMany({
            where: {
              userId: { in: users.map((u) => u.id) },
              date: { gte: isoDateToUtcDate(from), lte: isoDateToUtcDate(to) },
            },
            select: { userId: true, date: true, status: true, totalPoints: true },
          });

    // The minimum is weekly: a filled day carries the status of its week so far, so the
    // latest filled day of a week in the period gives the result of that week.
    const weekKeys = [...new Set(dates.map(weekStartOf))];
    const weeks = weekKeys.length;
    const weekResults = (own: typeof logs): DayStatus[] =>
      weekKeys.map((w) => {
        const filled = own
          .filter((l) => l.status !== 'NOT_FILLED' && weekStartOf(utcDateToIsoDate(l.date)) === w)
          .sort((a, b) => a.date.getTime() - b.date.getTime());
        return (filled.at(-1)?.status ?? 'NOT_FILLED') as DayStatus;
      });

    // ---- people
    const people: Array<Omit<RatingPersonDto, 'rank'>> = users.map((u) => {
      const own = logs.filter((l) => l.userId === u.id);
      const status = (l: { status: string }) => l.status as DayStatus;
      const totalPoints = own.reduce((s, l) => s + l.totalPoints, 0);
      const results = weekResults(own);
      const minMetWeeks = results.filter((r) => MET.includes(r)).length;
      return {
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        login: u.login,
        role: u.role,
        teamId: u.teamId,
        teamName: u.team?.name ?? null,
        totalPoints,
        avgPoints: days ? round1(totalPoints / days) : 0,
        days,
        filledDays: own.filter((l) => status(l) !== 'NOT_FILLED').length,
        weeks,
        minMetWeeks,
        belowMinWeeks: results.filter((r) => r === 'BELOW_MIN').length,
        percent: weeks ? Math.round((minMetWeeks / weeks) * 100) : 0,
      };
    });
    // Participants and captains are ranked apart; the captain list is built from everyone.
    const everyone = ranked(people, (p) => [p.totalPoints, p.percent]);
    const participants = ranked(
      people.filter((p) => p.role === 'MEMBER'),
      (p) => [p.totalPoints, p.percent],
    );

    // ---- cleanliness grades of the inspector
    const checks =
      selfOnly || days === 0 || teams.length === 0
        ? []
        : await this.prisma.cleanlinessCheck.findMany({
            where: {
              teamId: { in: teams.map((t) => t.id) },
              date: { gte: isoDateToUtcDate(from), lte: isoDateToUtcDate(to) },
            },
            select: {
              teamId: true,
              scores: { select: { score: true, maxScoreSnapshot: true } },
            },
          });
    const inspectorByTeam = new Map<string, number | null>();
    const inspectorScoreByTeam = new Map<string, { total: number; max: number } | null>();
    for (const t of teams) {
      const scores = checks.filter((c) => c.teamId === t.id).flatMap((c) => c.scores);
      const max = scores.reduce((s, x) => s + x.maxScoreSnapshot, 0);
      const total = scores.reduce((s, x) => s + x.score, 0);
      inspectorByTeam.set(t.id, max > 0 ? Math.round((total / max) * 100) : null);
      inspectorScoreByTeam.set(t.id, max > 0 ? { total, max } : null);
    }

    // ---- teams
    const teamRows: Array<Omit<RatingTeamDto, 'rank'>> = teams.map((t) => {
      const members = people.filter((p) => p.teamId === t.id);
      return {
        id: t.id,
        name: t.name,
        coach: t.coach
          ? { id: t.coach.id, firstName: t.coach.firstName, lastName: t.coach.lastName }
          : null,
        captain: t.captain,
        people: members.length,
        totalPoints: members.reduce((s, p) => s + p.totalPoints, 0),
        percent: Math.round(avg(members.map((p) => p.percent))),
        inspectorPercent: inspectorByTeam.get(t.id) ?? null,
        inspectorScore: inspectorScoreByTeam.get(t.id) ?? null,
      };
    });
    const teamRank = ranked(teamRows, (t) => [t.percent, t.totalPoints]);
    const teamPercentOf = new Map(teamRows.map((t) => [t.id, t.percent]));

    // ---- captains: the final score follows the club formula
    const w = settings.ratingTeamWeight;
    const captainRows: Array<Omit<RatingCaptainDto, 'rank'>> = everyone
      .filter((p) => p.role === 'CAPTAIN' && p.teamId)
      .map((p) => {
        const teamPercent = teamPercentOf.get(p.teamId!) ?? 0;
        const inspectorPercent = inspectorByTeam.get(p.teamId!) ?? null;
        const finalScore =
          inspectorPercent === null
            ? teamPercent
            : Math.round((w * teamPercent + (100 - w) * inspectorPercent) / 100);
        return { ...p, teamPercent, inspectorPercent, finalScore };
      });
    const captains = ranked(captainRows, (c) => [c.finalScore, c.totalPoints]);

    const coachLogins = new Map(
      teams.flatMap((t) => (t.coach ? [[t.coach.id, t.coach.login] as const] : [])),
    );

    // ---- coaches: only for the head coach and the administrator
    let coaches: RatingCoachDto[] | null = null;
    if (teamIds === null && !selfOnly) {
      const coachRows = new Map<string, Omit<RatingCoachDto, 'rank'>>();
      for (const t of teamRows) {
        if (!t.coach) continue;
        const row = coachRows.get(t.coach.id) ?? {
          ...t.coach,
          login: coachLogins.get(t.coach.id) ?? '',
          teams: 0,
          people: 0,
          totalPoints: 0,
          percent: 0,
        };
        row.teams += 1;
        row.people += t.people;
        row.totalPoints += t.totalPoints;
        coachRows.set(t.coach.id, row);
      }
      for (const row of coachRows.values()) {
        const own = teamRows.filter((t) => t.coach?.id === row.id && t.people > 0);
        row.percent = Math.round(avg(own.map((t) => t.percent)));
      }
      coaches = ranked([...coachRows.values()], (c) => [c.percent, c.totalPoints]);
    }

    // ---- trend of the period
    // Met by that day: the latest filled day of the week so far has a met status.
    const latestByUser = new Map<string, { week: IsoDate; status: DayStatus }>();
    const trend: RatingTrendPoint[] = dates.map((date) => {
      const of = logs.filter((l) => utcDateToIsoDate(l.date) === date);
      const week = weekStartOf(date);
      for (const l of of) {
        if (l.status !== 'NOT_FILLED') {
          latestByUser.set(l.userId, { week, status: l.status as DayStatus });
        }
      }
      let metCount = 0;
      for (const v of latestByUser.values()) if (v.week === week && MET.includes(v.status)) metCount++;
      return { date, totalPoints: of.reduce((s, l) => s + l.totalPoints, 0), metCount };
    });

    const totalPoints = people.reduce((s, p) => s + p.totalPoints, 0);
    return {
      period: query.period,
      from,
      to,
      today,
      teamWeight: w,
      summary: {
        people: people.length,
        totalPoints,
        avgPoints: people.length && days ? round1(totalPoints / (people.length * days)) : 0,
        percent: Math.round(avg(people.map((p) => p.percent))),
        best: participants[0] ?? null,
        worst: participants[participants.length - 1] ?? null,
      },
      headCoach,
      participants,
      everyone,
      captains,
      teams: teamRank,
      coaches,
      trend,
    };
  }
}
