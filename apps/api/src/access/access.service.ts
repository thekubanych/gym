import { Injectable } from '@nestjs/common';
import { type IsoDate, type Role, weekStartOf } from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';

/** A user as needed for access decisions. */
export interface ScopedUser {
  id: string;
  firstName: string;
  lastName: string;
  role: Role;
  teamId: string | null;
  tracksDaily: boolean;
  isActive: boolean;
  team: { id: string; name: string; coachId: string | null; captainId: string | null } | null;
}

export const scopedUserSelect = {
  id: true,
  firstName: true,
  lastName: true,
  role: true,
  teamId: true,
  tracksDaily: true,
  isActive: true,
  team: { select: { id: true, name: true, coachId: true, captainId: true } },
} as const;

/**
 * How a day is being edited:
 * - self: the owner, own diary, any day of the current week up to today
 *   (plus the offline grace period across the week boundary);
 * - team: the captain of the owner's team (the owner may be the captain), within the edit depth;
 * - admin: the administrator, any date up to today.
 */
export type DayEditMode = 'self' | 'team' | 'admin';

/**
 * Visibility rules of the club. Data outside the viewer's scope answers 404:
 * captain — own team, coach — teams of own captains, head coach and admin — everyone.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  canSee(viewer: AuthUser, target: ScopedUser): boolean {
    if (viewer.id === target.id) return true;
    switch (viewer.role) {
      case 'ADMIN':
      case 'HEAD_COACH':
        return true;
      case 'COACH':
        return target.team?.coachId === viewer.id;
      case 'CAPTAIN':
        return target.team !== null && target.team.captainId === viewer.id;
      default:
        return false;
    }
  }

  /** Loads a user the viewer may see, or answers 404. */
  async visibleUser(viewer: AuthUser, userId: string): Promise<ScopedUser> {
    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      select: scopedUserSelect,
    });
    if (!target || !this.canSee(viewer, target)) throw notFound();
    return target;
  }

  /** Loads a member (or the captain) of the captain's own team, or answers 404. */
  async teamMember(captain: AuthUser, userId: string): Promise<ScopedUser> {
    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      select: scopedUserSelect,
    });
    if (!target || !target.isActive || target.team?.captainId !== captain.id) throw notFound();
    return target;
  }

  /** The team this captain leads, or null. */
  async captainTeam(user: AuthUser): Promise<{ id: string; name: string } | null> {
    if (user.role !== 'CAPTAIN') return null;
    return this.prisma.team.findUnique({
      where: { captainId: user.id },
      select: { id: true, name: true },
    });
  }

  /**
   * The team of a captain; a captain without a team gets one right away (named by the last name),
   * so members created by or linked to this captain always have a place to go.
   */
  async ensureCaptainTeam(
    captainId: string,
    coachId: string | null = null,
  ): Promise<{ id: string; name: string } | null> {
    const existing = await this.prisma.team.findUnique({
      where: { captainId },
      select: { id: true, name: true },
    });
    if (existing) return existing;
    const captain = await this.prisma.user.findUnique({
      where: { id: captainId },
      select: { role: true, isActive: true, lastName: true },
    });
    if (!captain || captain.role !== 'CAPTAIN' || !captain.isActive) return null;
    return this.prisma.$transaction(async (tx) => {
      const team = await tx.team.create({
        data: { name: captain.lastName.slice(0, 60), captainId, coachId },
        select: { id: true, name: true },
      });
      await tx.user.update({ where: { id: captainId }, data: { teamId: team.id } });
      return team;
    });
  }

  /** Ids of teams the viewer may see; null means every team. */
  async visibleTeamIds(viewer: AuthUser): Promise<string[] | null> {
    switch (viewer.role) {
      case 'ADMIN':
      case 'HEAD_COACH':
        return null;
      case 'COACH': {
        const teams = await this.prisma.team.findMany({
          where: { coachId: viewer.id },
          select: { id: true },
        });
        return teams.map((t) => t.id);
      }
      default:
        return viewer.teamId ? [viewer.teamId] : [];
    }
  }

  /** Whether the team is visible to the viewer, or answers 404. */
  async assertTeamVisible(viewer: AuthUser, teamId: string): Promise<void> {
    const ids = await this.visibleTeamIds(viewer);
    if (ids !== null && !ids.includes(teamId)) throw notFound();
    const exists = await this.prisma.team.count({ where: { id: teamId } });
    if (!exists) throw notFound();
  }

  /** Whether `actor` may change `owner`'s day right now (the offline grace is checked apart). */
  canEditDay(
    mode: DayEditMode,
    actor: AuthUser,
    owner: ScopedUser,
    date: IsoDate,
    ctx: { today: IsoDate; editFrom: IsoDate },
  ): boolean {
    if (date > ctx.today) return false;
    switch (mode) {
      case 'admin':
        return actor.role === 'ADMIN';
      case 'self':
        return (
          actor.id === owner.id &&
          owner.tracksDaily &&
          date >= weekStartOf(ctx.today) &&
          date <= ctx.today
        );
      case 'team':
        return (
          actor.role === 'CAPTAIN' &&
          owner.isActive &&
          owner.tracksDaily &&
          owner.team?.captainId === actor.id &&
          date >= ctx.editFrom
        );
    }
  }
}
