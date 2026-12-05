import { Injectable } from '@nestjs/common';
import {
  addDays,
  type CreateMemberRequest,
  type CreateUserResponse,
  type IssuedCredentials,
  type DayStatus,
  dateRange,
  isoDateToUtcDate,
  type TeamResponse,
  utcDateToIsoDate,
  weekStartOf,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { AdminUsersService } from '../admin/admin-users.service';
import { type AuthUser } from '../auth/auth.types';
import { forbidden, notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
    private readonly users: AdminUsersService,
  ) {}

  /** A captain issues a new password to a member of their own team (not to themselves). */
  async resetMemberPassword(
    captain: AuthUser,
    memberId: string,
    password?: string,
  ): Promise<IssuedCredentials> {
    const member = await this.access.teamMember(captain, memberId);
    if (member.id === captain.id || member.role !== 'MEMBER') throw forbidden();
    return this.users.resetPassword(captain, member.id, password);
  }

  /** The captain adds a member to their own team; the limit of 5 is checked by the user service. */
  async createMember(captain: AuthUser, input: CreateMemberRequest): Promise<CreateUserResponse> {
    const team = await this.access.ensureCaptainTeam(captain.id);
    if (!team) throw notFound();
    return this.users.create(captain, {
      firstName: input.firstName,
      lastName: input.lastName,
      login: input.login,
      password: input.password,
      role: 'MEMBER',
      teamId: team.id,
    });
  }

  /** The captain's team: everyone's today and the last 7 days. */
  async forCaptain(captain: AuthUser): Promise<TeamResponse> {
    const team = await this.access.ensureCaptainTeam(captain.id);
    if (!team) throw notFound();
    const settings = await this.settings.get();
    const today = await this.settings.today();
    const from = weekStartOf(addDays(today, -6));
    const coach = await this.prisma.team
      .findUnique({
        where: { id: team.id },
        select: { coach: { select: { id: true, firstName: true, lastName: true } } },
      })
      .then((t) => t?.coach ?? null);

    const people = await this.prisma.user.findMany({
      where: { teamId: team.id, isActive: true, tracksDaily: true },
      select: { id: true, firstName: true, lastName: true, role: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    const logs = await this.prisma.dailyLog.findMany({
      where: {
        userId: { in: people.map((p) => p.id) },
        date: { gte: isoDateToUtcDate(from), lte: isoDateToUtcDate(today) },
      },
      select: { userId: true, date: true, status: true, totalPoints: true },
    });
    const byKey = new Map(logs.map((l) => [`${l.userId}|${utcDateToIsoDate(l.date)}`, l]));
    const days = dateRange(addDays(today, -6), today);

    const members = people
      .map((p) => {
        // The week so far: the latest filled day carries the weekly status.
        const weekSoFar = dateRange(weekStartOf(today), today)
          .map((d) => byKey.get(`${p.id}|${d}`))
          .filter((l) => l !== undefined);
        const latest = weekSoFar.filter((l) => l.status !== 'NOT_FILLED').at(-1);
        return {
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          role: p.role,
          isCaptain: p.id === captain.id,
          today: {
            status: (latest?.status ?? 'NOT_FILLED') as DayStatus,
            totalPoints: weekSoFar.reduce((sum, l) => sum + l.totalPoints, 0),
          },
          last7: days.map((date) => ({
            date,
            status: (byKey.get(`${p.id}|${date}`)?.status ?? 'NOT_FILLED') as DayStatus,
          })),
        };
      })
      // The captain first, then the members.
      .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain));

    return {
      team,
      coach,
      today,
      editFrom: this.settings.editFrom(today, settings),
      members,
    };
  }
}
