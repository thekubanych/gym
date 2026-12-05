import { HttpStatus, Injectable } from '@nestjs/common';
import { type Prisma } from '@club/db';
import {
  addDays,
  type IsoDate,
  isoDateToUtcDate,
  type PlanDto,
  type SavePlanRequest,
  savePlanRequestSchema,
  type TeamListItemDto,
  todayInTimeZone,
  utcDateToIsoDate,
  weekDates,
  weekStartOf,
} from '@club/shared';
import { type z } from 'zod';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { ApiError, badRequest, forbidden, notFound } from '../common/api-error';
import { ClockService } from '../common/clock.service';
import { toPlanItemDto } from '../dictionaries/mappers';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const person = { id: true, firstName: true, lastName: true } as const;
type ParsedSave = z.output<typeof savePlanRequestSchema>;

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
    private readonly clock: ClockService,
  ) {}

  /** Teams whose plans the viewer may open. */
  async teams(viewer: AuthUser): Promise<TeamListItemDto[]> {
    const ids = await this.access.visibleTeamIds(viewer);
    const teams = await this.prisma.team.findMany({
      where: ids === null ? {} : { id: { in: ids } },
      include: { coach: { select: person }, captain: { select: person } },
      orderBy: { name: 'asc' },
    });
    return teams.map((t) => ({ id: t.id, name: t.name, coach: t.coach, captain: t.captain }));
  }

  private async context() {
    const settings = await this.settings.get();
    const today = todayInTimeZone(settings.timeZone, this.clock.now());
    const currentWeek = weekStartOf(today);
    return { today, currentWeek, editFromWeek: addDays(currentWeek, -7 * settings.editDepthWeeks) };
  }

  /** Members and captains see their own team; coaches and above name the team. */
  private async resolveTeam(viewer: AuthUser, teamId: string | undefined) {
    let id: string | undefined;
    if (viewer.role === 'MEMBER' || viewer.role === 'CAPTAIN') {
      if (!viewer.teamId || (teamId && teamId !== viewer.teamId)) throw notFound();
      id = viewer.teamId;
    } else {
      if (!teamId) throw badRequest('VALIDATION', 'teamId is required');
      await this.access.assertTeamVisible(viewer, teamId);
      id = teamId;
    }
    const team = await this.prisma.team.findUnique({
      where: { id },
      select: { id: true, name: true, captainId: true },
    });
    if (!team) throw notFound();
    return team;
  }

  private assertMonday(weekStart: IsoDate): void {
    if (weekStartOf(weekStart) !== weekStart) {
      throw badRequest('VALIDATION', 'A week starts on Monday');
    }
  }

  private canEdit(
    viewer: AuthUser,
    team: { captainId: string | null },
    weekStart: IsoDate,
    ctx: { currentWeek: IsoDate; editFromWeek: IsoDate },
  ): boolean {
    const inWindow = weekStart <= ctx.currentWeek && weekStart >= ctx.editFromWeek;
    if (viewer.role === 'ADMIN') return weekStart <= ctx.currentWeek;
    return viewer.role === 'CAPTAIN' && team.captainId === viewer.id && inWindow;
  }

  async get(viewer: AuthUser, weekStart: IsoDate, teamId?: string): Promise<PlanDto> {
    this.assertMonday(weekStart);
    const team = await this.resolveTeam(viewer, teamId);
    const ctx = await this.context();
    // The sheet of the current week appears when it is first opened.
    if (weekStart === ctx.currentWeek) {
      await this.prisma.weeklyPlan.upsert({
        where: { teamId_weekStart: { teamId: team.id, weekStart: isoDateToUtcDate(weekStart) } },
        create: { teamId: team.id, weekStart: isoDateToUtcDate(weekStart) },
        update: {},
      });
    }
    return this.toDto(viewer, team, weekStart, ctx);
  }

  async save(
    viewer: AuthUser,
    weekStart: IsoDate,
    teamId: string | undefined,
    input: SavePlanRequest,
  ): Promise<PlanDto> {
    this.assertMonday(weekStart);
    const team = await this.resolveTeam(viewer, teamId);
    if (viewer.role !== 'CAPTAIN' && viewer.role !== 'ADMIN') throw forbidden();
    if (viewer.role === 'CAPTAIN' && team.captainId !== viewer.id) throw forbidden();
    const ctx = await this.context();
    if (!this.canEdit(viewer, team, weekStart, ctx)) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'WEEK_CLOSED', 'This week can no longer be changed');
    }
    const data = input as ParsedSave;
    const dates = new Set(weekDates(weekStart));
    const items = new Map((await this.prisma.planItem.findMany()).map((item) => [item.id, item]));

    for (const c of data.checks) {
      const item = items.get(c.planItemId);
      if (!item || item.block !== 'DAILY_CHECK') throw badRequest('UNKNOWN_PLAN_ITEM');
      if (!dates.has(c.date)) throw badRequest('VALIDATION', 'The date is outside of the week');
      if (c.date > ctx.today) {
        throw new ApiError(HttpStatus.FORBIDDEN, 'DATE_IN_FUTURE', 'The day has not come yet');
      }
    }
    for (const v of data.values) {
      const item = items.get(v.planItemId);
      if (!item || item.block === 'DAILY_CHECK') throw badRequest('UNKNOWN_PLAN_ITEM');
    }

    await this.prisma.$transaction(async (tx) => {
      const plan = await tx.weeklyPlan.upsert({
        where: { teamId_weekStart: { teamId: team.id, weekStart: isoDateToUtcDate(weekStart) } },
        create: { teamId: team.id, weekStart: isoDateToUtcDate(weekStart) },
        update: {},
      });
      for (const c of data.checks) {
        const where = {
          weeklyPlanId_planItemId_date: {
            weeklyPlanId: plan.id,
            planItemId: c.planItemId,
            date: isoDateToUtcDate(c.date),
          },
        };
        if (c.done === null) {
          await tx.planCheck.deleteMany({ where: where.weeklyPlanId_planItemId_date });
        } else {
          await tx.planCheck.upsert({
            where,
            create: { ...where.weeklyPlanId_planItemId_date, done: c.done },
            update: { done: c.done },
          });
        }
      }
      for (const v of data.values) {
        const item = items.get(v.planItemId)!;
        const value =
          item.block === 'WEEKLY_COUNT'
            ? { count: v.count ?? null, text: null }
            : { count: null, text: v.text ? v.text : null };
        await tx.planValue.upsert({
          where: { weeklyPlanId_planItemId: { weeklyPlanId: plan.id, planItemId: v.planItemId } },
          create: { weeklyPlanId: plan.id, planItemId: v.planItemId, ...value },
          update: value,
        });
      }
    });

    return this.toDto(viewer, team, weekStart, ctx);
  }

  /** Today's daily marks of the captain's team: how many of the active items are marked. */
  async todayMarks(teamId: string, today: IsoDate): Promise<{ marked: number; total: number }> {
    const weekStart = weekStartOf(today);
    const [items, plan] = await Promise.all([
      this.prisma.planItem.count({ where: { block: 'DAILY_CHECK', isActive: true } }),
      this.prisma.weeklyPlan.findUnique({
        where: { teamId_weekStart: { teamId, weekStart: isoDateToUtcDate(weekStart) } },
        select: {
          checks: {
            where: { date: isoDateToUtcDate(today), planItem: { isActive: true } },
            select: { id: true },
          },
        },
      }),
    ]);
    return { marked: plan?.checks.length ?? 0, total: items };
  }

  private async toDto(
    viewer: AuthUser,
    team: { id: string; name: string; captainId: string | null },
    weekStart: IsoDate,
    ctx: { today: IsoDate; currentWeek: IsoDate; editFromWeek: IsoDate },
  ): Promise<PlanDto> {
    const plan = await this.prisma.weeklyPlan.findUnique({
      where: { teamId_weekStart: { teamId: team.id, weekStart: isoDateToUtcDate(weekStart) } },
      include: { checks: true, values: true },
    });
    const used = new Set<string>([
      ...(plan?.checks ?? []).map((c) => c.planItemId),
      ...(plan?.values ?? []).map((v) => v.planItemId),
    ]);
    const where: Prisma.PlanItemWhereInput = {
      OR: [{ isActive: true }, { id: { in: [...used] } }],
    };
    const items = await this.prisma.planItem.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    return {
      team: { id: team.id, name: team.name },
      weekStart,
      dates: weekDates(weekStart),
      today: ctx.today,
      editable: this.canEdit(viewer, team, weekStart, ctx),
      items: items.map(toPlanItemDto),
      checks: (plan?.checks ?? []).map((c) => ({
        planItemId: c.planItemId,
        date: utcDateToIsoDate(c.date),
        done: c.done,
      })),
      values: (plan?.values ?? []).map((v) => ({
        planItemId: v.planItemId,
        count: v.count,
        text: v.text,
      })),
    };
  }
}
