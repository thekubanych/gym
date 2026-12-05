import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@club/db';
import {
  type AdminUserDto,
  type CreateUserRequest,
  type CreateUserResponse,
  generatePassword,
  type IssuedCredentials,
  makeLogin,
  randomLoginDigits,
  type Role,
  TEAM_MEMBERS_MAX,
  tracksDailyByDefault,
  type UpdateUserRequest,
} from '@club/shared';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { type AuthUser } from '../auth/auth.types';
import { hashPassword } from '../auth/passwords';
import { ApiError, badRequest, conflict, notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';

const userInclude = { team: { select: { id: true, name: true } } } as const;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;
type Tx = Prisma.TransactionClient;

const TEAM_ROLES: Role[] = ['MEMBER', 'CAPTAIN'];
const LOGIN_ATTEMPTS = 50;

export function toAdminUserDto(u: UserRow): AdminUserDto {
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    login: u.login,
    role: u.role,
    tracksDaily: u.tracksDaily,
    isActive: u.isActive,
    team: u.team ? { id: u.team.id, name: u.team.name } : null,
    createdAt: u.createdAt.toISOString(),
  };
}

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
  ) {}

  async list(params: {
    q?: string;
    role?: Role;
    includeInactive: boolean;
  }): Promise<AdminUserDto[]> {
    const q = params.q?.trim();
    const rows = await this.prisma.user.findMany({
      where: {
        ...(params.includeInactive ? {} : { isActive: true }),
        ...(params.role ? { role: params.role } : {}),
        ...(q
          ? {
              OR: [
                { firstName: { contains: q, mode: 'insensitive' } },
                { lastName: { contains: q, mode: 'insensitive' } },
                { login: { contains: q.toLowerCase() } },
              ],
            }
          : {}),
      },
      include: userInclude,
      orderBy: [{ isActive: 'desc' }, { lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return rows.map(toAdminUserDto);
  }

  async create(actor: AuthUser, input: CreateUserRequest): Promise<CreateUserResponse> {
    const password = input.password ?? generatePassword();
    const passwordHash = await hashPassword(password);
    const teamId = TEAM_ROLES.includes(input.role) ? (input.teamId ?? null) : null;
    if (!TEAM_ROLES.includes(input.role) && input.teamId) {
      throw badRequest('INVALID_ASSIGNMENT', 'Only members and captains belong to a team');
    }

    const user = await this.prisma.$transaction(async (tx) => {
      await this.assertRoleSlot(tx, input.role, null);
      if (teamId) await this.assertTeamSlot(tx, teamId, input.role, null);

      let created: UserRow | null = null;
      if (input.login) {
        const holder = await tx.user.findUnique({
          where: { login: input.login },
          select: { id: true, isActive: true },
        });
        if (holder?.isActive) throw conflict('LOGIN_TAKEN', 'This login is already taken');
        // A disabled ("deleted") account gives its login away; its history stays under an
        // archived name. "~" is not allowed in a login that can be typed, so it never clashes.
        if (holder) {
          await tx.user.update({
            where: { id: holder.id },
            data: { login: `${input.login.slice(0, 30)}~${holder.id.slice(0, 8)}` },
          });
        }
      }
      for (let i = 0; i < LOGIN_ATTEMPTS && !created; i++) {
        const login = input.login ?? makeLogin(input.lastName, randomLoginDigits());
        if (await tx.user.findUnique({ where: { login }, select: { id: true } })) continue;
        created = await tx.user.create({
          data: {
            firstName: input.firstName,
            lastName: input.lastName,
            login,
            passwordHash,
            role: input.role,
            // Members, captains and coaches always keep a diary; only the administrator
            // and the inspector may choose.
            tracksDaily: tracksDailyByDefault(input.role) ? true : (input.tracksDaily ?? false),
            teamId,
          },
          include: userInclude,
        });
      }
      if (!created) throw conflict('DUPLICATE_CODE', 'Could not find a free login');
      if (input.role === 'CAPTAIN' && teamId) {
        await tx.team.update({ where: { id: teamId }, data: { captainId: created.id } });
      } else if (input.role === 'CAPTAIN') {
        // A captain always leads a team: open one named by the last name.
        const team = await tx.team.create({
          data: { name: input.lastName.slice(0, 60), captainId: created.id },
        });
        created = await tx.user.update({
          where: { id: created.id },
          data: { teamId: team.id },
          include: userInclude,
        });
      }
      await this.audit.log(
        {
          actorId: actor.id,
          action: 'USER_CREATED',
          entity: 'User',
          entityId: created.id,
          payload: { role: created.role, teamId, login: created.login },
        },
        tx,
      );
      return created;
    });

    return { user: toAdminUserDto(user), credentials: { login: user.login, password } };
  }

  async update(actor: AuthUser, id: string, input: UpdateUserRequest): Promise<AdminUserDto> {
    const current = await this.prisma.user.findUnique({ where: { id }, include: userInclude });
    if (!current) throw notFound();
    if (id === actor.id && (input.role !== undefined || input.isActive === false)) {
      throw badRequest('CANNOT_CHANGE_SELF', 'Own role and access cannot be changed');
    }

    const role = input.role ?? current.role;
    const isActive = input.isActive ?? current.isActive;
    let teamId = input.teamId !== undefined ? input.teamId : current.teamId;
    if (!TEAM_ROLES.includes(role) || !isActive) {
      if (input.teamId && TEAM_ROLES.includes(role) === false) {
        throw badRequest('INVALID_ASSIGNMENT', 'Only members and captains belong to a team');
      }
      teamId = null;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (isActive && (role !== current.role || !current.isActive)) {
        await this.assertRoleSlot(tx, role, id);
      }
      if (isActive && teamId && (teamId !== current.teamId || role !== current.role)) {
        await this.assertTeamSlot(tx, teamId, role, id);
      }

      // Free what the user led before: the captaincy and, for a coach, the teams.
      if (
        current.role === 'CAPTAIN' &&
        (role !== 'CAPTAIN' || teamId !== current.teamId || !isActive)
      ) {
        await tx.team.updateMany({ where: { captainId: id }, data: { captainId: null } });
      }
      if (current.role === 'COACH' && (role !== 'COACH' || !isActive)) {
        await tx.team.updateMany({ where: { coachId: id }, data: { coachId: null } });
      }

      let row = await tx.user.update({
        where: { id },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          role,
          teamId,
          isActive,
          tracksDaily: tracksDailyByDefault(role)
            ? true
            : (input.tracksDaily ??
              (input.role && input.role !== current.role ? false : undefined)),
        },
        include: userInclude,
      });
      if (role === 'CAPTAIN' && teamId && isActive) {
        await tx.team.update({ where: { id: teamId }, data: { captainId: id } });
      } else if (role === 'CAPTAIN' && isActive && !row.teamId) {
        const team = await tx.team.create({
          data: { name: row.lastName.slice(0, 60), captainId: id },
        });
        row = await tx.user.update({
          where: { id },
          data: { teamId: team.id },
          include: userInclude,
        });
      }
      await this.audit.log(
        {
          actorId: actor.id,
          action: !isActive && current.isActive ? 'USER_DEACTIVATED' : 'USER_UPDATED',
          entity: 'User',
          entityId: id,
          payload: JSON.parse(JSON.stringify(input)) as Prisma.InputJsonValue,
        },
        tx,
      );
      return row;
    });

    if (!isActive && current.isActive) await this.auth.revokeAllSessions(id);
    return toAdminUserDto(updated);
  }

  deactivate(actor: AuthUser, id: string): Promise<AdminUserDto> {
    return this.update(actor, id, { isActive: false });
  }

  /**
   * Permanent deletion of an already disabled user together with their own days, notices and
   * sessions. Days of other people that this user filled in stay: they pass to the administrator.
   * An inspector with graded cleanliness checks cannot be deleted (the grades would lose their author).
   */
  async deletePermanently(
    actor: AuthUser,
    id: string,
    opts: { requireDisabled: boolean } = { requireDisabled: true },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw notFound();
    if (id === actor.id) {
      throw badRequest('CANNOT_CHANGE_SELF', 'Own account cannot be deleted');
    }
    if (user.isActive && opts.requireDisabled) {
      throw conflict('USER_NOT_DISABLED', 'Disable the user before deleting');
    }
    await this.prisma.$transaction(async (tx) => {
      if (await tx.cleanlinessCheck.count({ where: { inspectorId: id } })) {
        throw conflict('USER_HAS_RECORDS', 'The user has graded cleanliness checks');
      }
      await tx.dailyEntry.updateMany({
        where: { enteredById: id, dailyLog: { userId: { not: id } } },
        data: { enteredById: actor.id },
      });
      await tx.user.delete({ where: { id } });
      await this.audit.log(
        {
          actorId: actor.id,
          action: 'USER_DELETED',
          entity: 'User',
          entityId: id,
          payload: { login: user.login, role: user.role },
        },
        tx,
      );
    });
  }

  /** A new password (the given one or a random one); every session of the user is closed. */
  async resetPassword(actor: AuthUser, id: string, chosen?: string): Promise<IssuedCredentials> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw notFound();
    const password = chosen ?? generatePassword();
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(password) },
    });
    await this.auth.revokeAllSessions(id);
    await this.audit.log({
      actorId: actor.id,
      action: 'PASSWORD_RESET',
      entity: 'User',
      entityId: id,
    });
    return { login: user.login, password };
  }

  /** One head coach per club. */
  private async assertRoleSlot(tx: Tx, role: Role, exceptUserId: string | null): Promise<void> {
    if (role !== 'HEAD_COACH') return;
    const other = await tx.user.findFirst({
      where: {
        role: 'HEAD_COACH',
        isActive: true,
        ...(exceptUserId ? { id: { not: exceptUserId } } : {}),
      },
      select: { id: true },
    });
    if (other) throw conflict('HEAD_COACH_EXISTS', 'The club already has a head coach');
  }

  /** A team holds one captain and up to five members. */
  private async assertTeamSlot(
    tx: Tx,
    teamId: string,
    role: Role,
    exceptUserId: string | null,
  ): Promise<void> {
    const team = await tx.team.findUnique({ where: { id: teamId } });
    if (!team) throw badRequest('INVALID_ASSIGNMENT', 'Team not found');
    if (role === 'CAPTAIN') {
      if (team.captainId && team.captainId !== exceptUserId) {
        throw conflict('TEAM_HAS_CAPTAIN', 'The team already has a captain');
      }
      return;
    }
    if (role === 'MEMBER') {
      const members = await tx.user.count({
        where: {
          teamId,
          role: 'MEMBER',
          isActive: true,
          ...(exceptUserId ? { id: { not: exceptUserId } } : {}),
        },
      });
      if (members >= TEAM_MEMBERS_MAX) {
        throw new ApiError(HttpStatus.CONFLICT, 'TEAM_FULL', 'The team already has 5 members');
      }
    }
  }
}
