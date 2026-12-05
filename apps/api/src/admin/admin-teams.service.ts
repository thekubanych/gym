import { Injectable } from '@nestjs/common';
import {
  type AdminTeamDto,
  type StructurePersonDto,
  type StructureResponse,
  type StructureTeamDto,
} from '@club/shared';
import { AuditService } from '../audit/audit.service';
import { type AuthUser } from '../auth/auth.types';
import { badRequest, conflict, notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';

const person = { id: true, firstName: true, lastName: true } as const;
const structurePerson = { ...person, login: true, role: true, isActive: true } as const;

@Injectable()
export class AdminTeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<AdminTeamDto[]> {
    const teams = await this.prisma.team.findMany({
      include: {
        coach: { select: person },
        captain: { select: person },
        _count: { select: { users: { where: { role: 'MEMBER', isActive: true } } } },
      },
      orderBy: { name: 'asc' },
    });
    return teams.map((t) => ({
      id: t.id,
      name: t.name,
      coach: t.coach,
      captain: t.captain,
      memberCount: t._count.users,
    }));
  }

  private async assertCoach(coachId: string | null | undefined): Promise<void> {
    if (!coachId) return;
    const coach = await this.prisma.user.findUnique({ where: { id: coachId } });
    // The head coach may lead a team too (a small club may have no separate coaches).
    if (!coach || (coach.role !== 'COACH' && coach.role !== 'HEAD_COACH') || !coach.isActive) {
      throw badRequest('INVALID_ASSIGNMENT', 'A team is led by an active coach');
    }
  }

  async create(
    actor: AuthUser,
    input: { name: string; coachId?: string | null },
  ): Promise<AdminTeamDto> {
    await this.assertCoach(input.coachId);
    const team = await this.prisma.team.create({
      data: { name: input.name, coachId: input.coachId ?? null },
    });
    await this.audit.log({
      actorId: actor.id,
      action: 'TEAM_CREATED',
      entity: 'Team',
      entityId: team.id,
      payload: { name: input.name, coachId: input.coachId ?? null },
    });
    return (await this.list()).find((t) => t.id === team.id)!;
  }

  async update(
    actor: AuthUser,
    id: string,
    input: { name?: string; coachId?: string | null },
  ): Promise<AdminTeamDto> {
    const team = await this.prisma.team.findUnique({ where: { id } });
    if (!team) throw notFound();
    await this.assertCoach(input.coachId);
    await this.prisma.team.update({
      where: { id },
      data: { name: input.name, coachId: input.coachId },
    });
    await this.audit.log({
      actorId: actor.id,
      action: 'TEAM_UPDATED',
      entity: 'Team',
      entityId: id,
      payload: { ...input },
    });
    return (await this.list()).find((t) => t.id === id)!;
  }

  /**
   * Only a team without people can be removed. Filled plans are deleted with the team only
   * when the administrator confirms it (`deletePlans`); otherwise TEAM_HAS_PLANS is returned.
   * An empty plan sheet appears when the week is merely opened, so it does not count.
   */
  async remove(actor: AuthUser, id: string, deletePlans = false): Promise<void> {
    const team = await this.prisma.team.findUnique({
      where: { id },
      include: { _count: { select: { users: { where: { isActive: true } } } } },
    });
    if (!team) throw notFound();
    const filledPlans = await this.prisma.weeklyPlan.count({
      where: {
        teamId: id,
        OR: [
          { checks: { some: {} } },
          {
            values: {
              some: { OR: [{ count: { not: null } }, { text: { not: null, notIn: [''] } }] },
            },
          },
        ],
      },
    });
    if (team._count.users > 0) {
      throw conflict('TEAM_NOT_EMPTY', 'The team has people');
    }
    if (filledPlans > 0 && !deletePlans) {
      throw conflict('TEAM_HAS_PLANS', 'The team has filled plans');
    }
    await this.prisma.$transaction([
      this.prisma.user.updateMany({ where: { teamId: id }, data: { teamId: null } }),
      this.prisma.team.delete({ where: { id } }),
    ]);
    await this.audit.log({
      actorId: actor.id,
      action: 'TEAM_DELETED',
      entity: 'Team',
      entityId: id,
      payload: { name: team.name },
    });
  }

  /** Head coach → coaches → teams → captain and members. */
  async structure(): Promise<StructureResponse> {
    const [headCoach, coaches, teams, loose] = await Promise.all([
      this.prisma.user.findFirst({
        where: { role: 'HEAD_COACH', isActive: true },
        select: structurePerson,
      }),
      this.prisma.user.findMany({
        where: { role: 'COACH', isActive: true },
        select: structurePerson,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
      this.prisma.team.findMany({
        include: {
          captain: { select: structurePerson },
          users: {
            where: { role: 'MEMBER', isActive: true },
            select: structurePerson,
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { role: { in: ['MEMBER', 'CAPTAIN'] }, isActive: true, teamId: null },
        select: structurePerson,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
    ]);

    const toTeam = (t: (typeof teams)[number]): StructureTeamDto => ({
      id: t.id,
      name: t.name,
      captain: t.captain && t.captain.isActive ? (t.captain as StructurePersonDto) : null,
      members: t.users as StructurePersonDto[],
    });

    return {
      headCoach: headCoach as StructurePersonDto | null,
      coaches: coaches.map((c) => ({
        ...(c as StructurePersonDto),
        teams: teams.filter((t) => t.coachId === c.id).map(toTeam),
      })),
      unassignedTeams: teams
        .filter((t) => !t.coachId || !coaches.some((c) => c.id === t.coachId))
        .map(toTeam),
      unassignedPeople: loose as StructurePersonDto[],
    };
  }
}
