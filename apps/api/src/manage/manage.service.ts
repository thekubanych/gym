import { Injectable } from '@nestjs/common';
import {
  type AdminUserDto,
  type CreateUserResponse,
  type IssuedCredentials,
  type ManageAssignRequest,
  type ManageCreateUserRequest,
  type Role,
} from '@club/shared';
import { AdminTeamsService } from '../admin/admin-teams.service';
import { AdminUsersService, toAdminUserDto } from '../admin/admin-users.service';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { badRequest, conflict, forbidden, notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';

/** Who may create which role. Everything is checked here, the web only hides buttons. */
const CREATABLE: Partial<Record<Role, Role[]>> = {
  CAPTAIN: ['MEMBER'],
  COACH: ['CAPTAIN', 'MEMBER'],
  HEAD_COACH: ['COACH', 'CAPTAIN', 'MEMBER'],
};

interface Target {
  id: string;
  role: Role;
  team: { id?: string; coachId: string | null; captainId: string | null } | null;
}

/**
 * Delegated user management with a strict scope:
 * captain — members of the own team; coach — captains and members of the own teams;
 * head coach — coaches, captains and members of the whole club.
 * Anything outside the scope answers 404, so ids of other branches reveal nothing.
 */
@Injectable()
export class ManageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: AdminUsersService,
    private readonly teams: AdminTeamsService,
    private readonly access: AccessService,
  ) {}

  private manageable(actor: AuthUser, t: Target): boolean {
    if (t.id === actor.id) return false;
    switch (actor.role) {
      case 'CAPTAIN':
        return t.role === 'MEMBER' && t.team?.captainId === actor.id;
      case 'COACH':
        return (t.role === 'MEMBER' || t.role === 'CAPTAIN') && t.team?.coachId === actor.id;
      case 'HEAD_COACH':
        return t.role === 'MEMBER' || t.role === 'CAPTAIN' || t.role === 'COACH';
      default:
        return false;
    }
  }

  private async target(actor: AuthUser, id: string): Promise<Target> {
    const t = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        isActive: true,
        team: { select: { id: true, coachId: true, captainId: true } },
      },
    });
    if (!t || !this.manageable(actor, t)) throw notFound();
    return t;
  }

  /** People the actor manages (coach and head coach screens). */
  async list(actor: AuthUser): Promise<AdminUserDto[]> {
    const where =
      actor.role === 'COACH'
        ? { role: { in: ['CAPTAIN', 'MEMBER'] as Role[] }, team: { coachId: actor.id } }
        : actor.role === 'HEAD_COACH'
          ? { role: { in: ['COACH', 'CAPTAIN', 'MEMBER'] as Role[] } }
          : null;
    if (!where) throw forbidden();
    const rows = await this.prisma.user.findMany({
      where: { ...where, isActive: true },
      include: { team: { select: { id: true, name: true } } },
      orderBy: [{ role: 'asc' }, { lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return rows.map(toAdminUserDto);
  }

  async create(actor: AuthUser, input: ManageCreateUserRequest): Promise<CreateUserResponse> {
    if (!CREATABLE[actor.role]?.includes(input.role)) throw forbidden();
    const base = {
      firstName: input.firstName,
      lastName: input.lastName,
      login: input.login,
      password: input.password,
      role: input.role,
    };

    if (input.role === 'COACH') return this.users.create(actor, base);

    if (input.role === 'MEMBER') {
      const teamId = actor.role === 'CAPTAIN' ? await this.ownTeamId(actor) : input.teamId;
      if (!teamId) throw badRequest('INVALID_ASSIGNMENT', 'A member needs a team');
      await this.assertTeamInScope(actor, teamId);
      return this.users.create(actor, { ...base, teamId });
    }

    // CAPTAIN: a new team is opened for them under the coach.
    const coachId = actor.role === 'COACH' ? actor.id : input.coachId;
    if (!coachId) throw badRequest('INVALID_ASSIGNMENT', 'A captain needs a coach');
    const team = await this.teams.create(actor, {
      name: input.teamName ?? input.lastName,
      coachId,
    });
    try {
      return await this.users.create(actor, { ...base, teamId: team.id });
    } catch (err) {
      // Do not leave an empty team behind when the account could not be created.
      await this.prisma.team.delete({ where: { id: team.id } }).catch(() => undefined);
      throw err;
    }
  }

  async resetPassword(actor: AuthUser, id: string, password?: string): Promise<IssuedCredentials> {
    await this.target(actor, id);
    return this.users.resetPassword(actor, id, password);
  }

  /** Links a member to another captain, or a captain to another coach. */
  async assign(actor: AuthUser, id: string, input: ManageAssignRequest): Promise<AdminUserDto> {
    const t = await this.target(actor, id);

    if (t.role === 'MEMBER') {
      if (!input.captainId) throw badRequest('INVALID_ASSIGNMENT', 'Choose a captain');
      const captain = await this.prisma.user.findUnique({
        where: { id: input.captainId },
        select: { role: true, isActive: true, team: { select: { id: true, coachId: true } } },
      });
      // A captain without a team gets one now (under the acting coach, if a coach links).
      if (captain?.role === 'CAPTAIN' && captain.isActive && !captain.team) {
        const opened = await this.access.ensureCaptainTeam(
          input.captainId,
          actor.role === 'COACH' ? actor.id : null,
        );
        if (opened)
          captain.team = { id: opened.id, coachId: actor.role === 'COACH' ? actor.id : null };
      }
      // A coach may only move members between the captains of the own teams.
      if (
        !captain ||
        captain.role !== 'CAPTAIN' ||
        !captain.isActive ||
        !captain.team ||
        (actor.role === 'COACH' && captain.team.coachId !== actor.id)
      ) {
        throw notFound();
      }
      return this.users.update(actor, id, { teamId: captain.team.id });
    }

    if (t.role === 'CAPTAIN') {
      if (actor.role !== 'HEAD_COACH') throw forbidden();
      if (!input.coachId) throw badRequest('INVALID_ASSIGNMENT', 'Choose a coach');
      if (!t.team?.id) throw badRequest('INVALID_ASSIGNMENT', 'The captain has no team');
      await this.teams.update(actor, t.team.id, { coachId: input.coachId });
      const row = await this.prisma.user.findUnique({
        where: { id },
        include: { team: { select: { id: true, name: true } } },
      });
      return toAdminUserDto(row!);
    }

    throw forbidden();
  }

  /** Permanent deletion; the login becomes free right away. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    const t = await this.target(actor, id);
    if (t.role === 'COACH') {
      const teams = await this.prisma.team.count({ where: { coachId: id } });
      if (teams > 0) throw conflict('COACH_HAS_TEAMS', 'Reassign the teams of the coach first');
    }
    await this.users.deletePermanently(actor, id, { requireDisabled: false });
  }

  private async ownTeamId(captain: AuthUser): Promise<string> {
    const team = await this.access.ensureCaptainTeam(captain.id);
    if (!team) throw notFound();
    return team.id;
  }

  private async assertTeamInScope(actor: AuthUser, teamId: string): Promise<void> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, coachId: true, captainId: true },
    });
    if (!team) throw notFound();
    if (actor.role === 'CAPTAIN' && team.captainId !== actor.id) throw notFound();
    if (actor.role === 'COACH' && team.coachId !== actor.id) throw notFound();
  }
}
