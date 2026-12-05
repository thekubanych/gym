import { Injectable } from '@nestjs/common';
import {
  DAY_STATUSES,
  type DayStatus,
  type IsoDate,
  isoDateToUtcDate,
  type OverviewPersonDto,
  type OverviewResponse,
  type OverviewTeamDto,
  type StatusCounts,
  weekStartOf,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const person = { id: true, firstName: true, lastName: true } as const;

function emptyCounts(): StatusCounts {
  return Object.fromEntries(DAY_STATUSES.map((s) => [s, 0])) as StatusCounts;
}

function countOf(people: OverviewPersonDto[]): StatusCounts {
  const counts = emptyCounts();
  for (const p of people) counts[p.status] += 1;
  return counts;
}

/** Who has reached the weekly minimum so far: per team, per coach and for the whole club. */
@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
  ) {}

  async get(
    viewer: AuthUser,
    query: { date?: IsoDate; coachId?: string; teamId?: string },
  ): Promise<OverviewResponse> {
    const today = await this.settings.today();
    const date = query.date ?? today;
    const wholeClub = viewer.role === 'ADMIN' || viewer.role === 'HEAD_COACH';

    let teamIds = await this.access.visibleTeamIds(viewer);
    if (query.coachId) {
      if (!wholeClub && query.coachId !== viewer.id) throw notFound();
      const ofCoach = (
        await this.prisma.team.findMany({ where: { coachId: query.coachId }, select: { id: true } })
      ).map((t) => t.id);
      teamIds = teamIds === null ? ofCoach : teamIds.filter((id) => ofCoach.includes(id));
    }
    if (query.teamId) {
      if (teamIds !== null && !teamIds.includes(query.teamId)) throw notFound();
      teamIds = [query.teamId];
    }

    const teams = await this.prisma.team.findMany({
      where: teamIds === null ? {} : { id: { in: teamIds } },
      select: { id: true, name: true, coachId: true, captain: { select: person } },
      orderBy: { name: 'asc' },
    });
    if (query.teamId && teams.length === 0) throw notFound();

    const filtered = Boolean(query.coachId || query.teamId);
    const people = await this.prisma.user.findMany({
      where: {
        isActive: true,
        tracksDaily: true,
        OR: [
          { teamId: { in: teams.map((t) => t.id) } },
          ...(wholeClub && !filtered ? [{ teamId: null }] : []),
        ],
      },
      select: { ...person, role: true, teamId: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    // The minimum is weekly: each person's week so far, from Wednesday up to the date.
    // The latest filled day carries the status of the week; points add up over the week.
    const logs = await this.prisma.dailyLog.findMany({
      where: {
        userId: { in: people.map((p) => p.id) },
        date: { gte: isoDateToUtcDate(weekStartOf(date)), lte: isoDateToUtcDate(date) },
      },
      select: { userId: true, status: true, totalPoints: true },
      orderBy: { date: 'asc' },
    });
    const byUser = new Map<string, { status: string; totalPoints: number }>();
    for (const l of logs) {
      const so = byUser.get(l.userId) ?? { status: 'NOT_FILLED', totalPoints: 0 };
      byUser.set(l.userId, {
        status: l.status === 'NOT_FILLED' ? so.status : l.status,
        totalPoints: so.totalPoints + l.totalPoints,
      });
    }

    const rows: OverviewPersonDto[] = people.map((p) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      role: p.role,
      teamId: p.teamId,
      status: (byUser.get(p.id)?.status ?? 'NOT_FILLED') as DayStatus,
      totalPoints: byUser.get(p.id)?.totalPoints ?? 0,
    }));

    const teamDtos: OverviewTeamDto[] = teams.map((t) => {
      const members = rows
        .filter((r) => r.teamId === t.id)
        .sort((a, b) => Number(b.id === t.captain?.id) - Number(a.id === t.captain?.id));
      return {
        id: t.id,
        name: t.name,
        coachId: t.coachId,
        captain: t.captain,
        counts: countOf(members),
        members,
      };
    });
    const unassigned = rows.filter((r) => r.teamId === null);

    let coaches: OverviewResponse['coaches'] = null;
    if (wholeClub) {
      const list = await this.prisma.user.findMany({
        where: { role: 'COACH', isActive: true, ...(query.coachId ? { id: query.coachId } : {}) },
        select: person,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      });
      coaches = list.map((c) => {
        const own = teamDtos.filter((t) => t.coachId === c.id);
        return {
          ...c,
          teamIds: own.map((t) => t.id),
          counts: countOf(own.flatMap((t) => t.members)),
        };
      });
    }

    const fullNormEnabled =
      (await this.prisma.exercise.count({ where: { isActive: true, fullValue: { not: null } } })) >
      0;

    return {
      date,
      today,
      fullNormEnabled,
      counts: countOf(rows),
      coaches,
      teams: teamDtos,
      unassigned,
    };
  }
}
