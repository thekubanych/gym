import { HttpStatus, Injectable } from '@nestjs/common';
import {
  addDays,
  type CleanlinessCategoryDto,
  type CleanlinessCheckDto,
  type CleanlinessTeamResponse,
  type CleanlinessWeekResponse,
  type CreateCleanlinessCategoryRequest,
  type IsoDate,
  isoDateToUtcDate,
  monthBounds,
  type SaveCleanlinessRequest,
  type UpdateCleanlinessCategoryRequest,
  utcDateToIsoDate,
  weekStartOf,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { type AuthUser } from '../auth/auth.types';
import { ApiError, badRequest, notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { SettingsService } from '../settings/settings.service';
import { CLEANLINESS_PRESET, PRESET_MAX_SCORE } from './preset';

const person = { id: true, firstName: true, lastName: true } as const;

const checkInclude = {
  captain: { select: person },
  inspector: { select: person },
  scores: { select: { categoryId: true, score: true, maxScoreSnapshot: true } },
} as const;

type CheckRow = {
  teamId: string;
  date: Date;
  comment: string | null;
  updatedAt: Date;
  captain: { id: string; firstName: string; lastName: string } | null;
  inspector: { id: string; firstName: string; lastName: string };
  scores: Array<{ categoryId: string; score: number; maxScoreSnapshot: number }>;
};

function toCheckDto(c: CheckRow): CleanlinessCheckDto {
  const scores = c.scores.map((s) => ({
    categoryId: s.categoryId,
    score: s.score,
    maxScore: s.maxScoreSnapshot,
  }));
  return {
    teamId: c.teamId,
    date: utcDateToIsoDate(c.date),
    captain: c.captain,
    inspector: c.inspector,
    scores,
    total: scores.reduce((sum, s) => sum + s.score, 0),
    max: scores.reduce((sum, s) => sum + s.maxScore, 0),
    comment: c.comment,
    updatedAt: c.updatedAt.toISOString(),
  };
}

const PUSH_TEXT = {
  ky: (team: string, total: number, max: number) => `Тазалык: ${team} — ${total}/${max}`,
  ru: (team: string, total: number, max: number) => `Тазалык: ${team} — ${total}/${max}`,
  en: (team: string, total: number, max: number) => `Cleanliness: ${team} — ${total}/${max}`,
};

/**
 * "Тазалык": the inspector visits every team once a week and scores it on the day of the visit.
 * The grade goes to the captain of the team; results are open to the inspector, captains,
 * coaches, the head coach and the administrator.
 */
@Injectable()
export class CleanlinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly push: PushService,
    private readonly access: AccessService,
  ) {}

  private async rules() {
    const settings = await this.settings.get();
    const today = await this.settings.today();
    return {
      days: settings.cleanlinessDays,
      today,
      editFrom: this.settings.editFrom(today, settings),
    };
  }

  private canScore(viewer: AuthUser, date: IsoDate, r: Awaited<ReturnType<typeof this.rules>>) {
    if (date > r.today) return false;
    if (viewer.role === 'ADMIN') return true;
    return viewer.role === 'INSPECTOR' && date >= r.editFrom;
  }

  async week(viewer: AuthUser, asked?: IsoDate): Promise<CleanlinessWeekResponse> {
    const r = await this.rules();
    const weekStart = weekStartOf(asked ?? r.today);
    const all = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    // The inspector visits a captain once a week, on any day of the week.
    const dates = all;

    // A captain sees only the own team, a coach only the own teams; the inspector,
    // the head coach and the administrator see the whole club.
    const scope = viewer.role === 'INSPECTOR' ? null : await this.access.visibleTeamIds(viewer);
    const [teams, checks] = await Promise.all([
      this.prisma.team.findMany({
        where: scope === null ? {} : { id: { in: scope } },
        select: { id: true, name: true, captain: { select: person } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.cleanlinessCheck.findMany({
        where: {
          date: { gte: isoDateToUtcDate(all[0]!), lte: isoDateToUtcDate(all[6]!) },
          ...(scope === null ? {} : { teamId: { in: scope } }),
        },
        include: checkInclude,
        orderBy: { date: 'asc' },
      }),
    ]);
    const used = new Set(checks.flatMap((c) => c.scores.map((s) => s.categoryId)));
    const categories = await this.prisma.cleanlinessCategory.findMany({
      where: { OR: [{ isActive: true }, { id: { in: [...used] } }] },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });

    return {
      weekStart,
      today: r.today,
      dates,
      checkDays: r.days,
      categories: categories.map((c) => this.categoryDto(c)),
      teams,
      checks: checks.map(toCheckDto),
      editableDates: dates.filter((d) => this.canScore(viewer, d, r)),
    };
  }

  /** Every check of one team in a month; 404 for a team the viewer does not see. */
  async teamMonth(
    viewer: AuthUser,
    teamId: string,
    asked?: IsoDate,
  ): Promise<CleanlinessTeamResponse> {
    // The inspector, the head coach and the administrator see the whole club.
    if (viewer.role !== 'INSPECTOR') await this.access.assertTeamVisible(viewer, teamId);
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, name: true, captain: { select: person } },
    });
    if (!team) throw notFound();
    const today = await this.settings.today();
    const { from, to } = monthBounds(asked ?? today);
    const checks = await this.prisma.cleanlinessCheck.findMany({
      where: { teamId, date: { gte: isoDateToUtcDate(from), lte: isoDateToUtcDate(to) } },
      include: checkInclude,
      orderBy: { date: 'asc' },
    });
    const used = new Set(checks.flatMap((c) => c.scores.map((s) => s.categoryId)));
    const categories = await this.prisma.cleanlinessCategory.findMany({
      where: { OR: [{ isActive: true }, { id: { in: [...used] } }] },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
    return {
      team,
      from,
      to,
      today,
      categories: categories.map((c) => this.categoryDto(c)),
      checks: checks.map(toCheckDto),
    };
  }

  async save(
    actor: AuthUser,
    teamId: string,
    date: IsoDate,
    input: SaveCleanlinessRequest,
  ): Promise<CleanlinessCheckDto | null> {
    const r = await this.rules();
    if (date > r.today) throw badRequest('DATE_IN_FUTURE', 'The day has not come yet');
    if (!this.canScore(actor, date, r)) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'DAY_CLOSED', 'The day is closed');
    }
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, name: true, captainId: true },
    });
    if (!team) throw notFound();

    const existing = await this.prisma.cleanlinessCheck.findUnique({
      where: { teamId_date: { teamId, date: isoDateToUtcDate(date) } },
      include: { scores: true },
    });
    // One check per team per week: change the one that exists instead of adding another.
    if (!existing && input.scores.length > 0) {
      const weekStart = weekStartOf(date);
      const sameWeek = await this.prisma.cleanlinessCheck.count({
        where: {
          teamId,
          date: {
            gte: isoDateToUtcDate(weekStart),
            lte: isoDateToUtcDate(addDays(weekStart, 6)),
          },
        },
      });
      if (sameWeek > 0) {
        throw badRequest('WEEK_ALREADY_CHECKED', 'The team is already checked this week');
      }
    }
    const scored = new Set(existing?.scores.map((s) => s.categoryId) ?? []);
    const ids = [...new Set(input.scores.map((s) => s.categoryId))];
    if (ids.length !== input.scores.length) {
      throw badRequest('VALIDATION', 'A category is scored once');
    }
    const categories = await this.prisma.cleanlinessCategory.findMany({
      where: { id: { in: ids } },
    });
    const byId = new Map(categories.map((c) => [c.id, c]));
    for (const s of input.scores) {
      const c = byId.get(s.categoryId);
      if (!c || (!c.isActive && !scored.has(c.id))) {
        throw badRequest('UNKNOWN_CATEGORY', 'Unknown category');
      }
      if (s.score > c.maxScore) throw badRequest('SCORE_OUT_OF_RANGE', 'The score is too high');
    }

    if (input.scores.length === 0) {
      if (existing) await this.prisma.cleanlinessCheck.delete({ where: { id: existing.id } });
      await this.audit.log({
        actorId: actor.id,
        action: 'CLEANLINESS_SAVED',
        entity: 'Team',
        entityId: teamId,
        payload: { date, removed: true },
      });
      return null;
    }

    const comment = input.comment?.trim() || null;
    const saved = await this.prisma.$transaction(async (tx) => {
      const check = await tx.cleanlinessCheck.upsert({
        where: { teamId_date: { teamId, date: isoDateToUtcDate(date) } },
        create: {
          teamId,
          date: isoDateToUtcDate(date),
          captainId: team.captainId,
          inspectorId: actor.id,
          comment,
        },
        update: { inspectorId: actor.id, comment, updatedAt: new Date() },
      });
      await tx.cleanlinessScore.deleteMany({ where: { checkId: check.id } });
      await tx.cleanlinessScore.createMany({
        data: input.scores.map((s) => ({
          checkId: check.id,
          categoryId: s.categoryId,
          score: s.score,
          maxScoreSnapshot: byId.get(s.categoryId)!.maxScore,
        })),
      });
      return tx.cleanlinessCheck.findUniqueOrThrow({
        where: { id: check.id },
        include: checkInclude,
      });
    });
    await this.audit.log({
      actorId: actor.id,
      action: 'CLEANLINESS_SAVED',
      entity: 'Team',
      entityId: teamId,
      payload: { date, scores: input.scores },
    });

    const dto = toCheckDto(saved);
    // The captain learns the grade of the team once, when the check first appears.
    if (!existing && saved.captainId) {
      const subs = await this.prisma.pushSubscription.findMany({
        where: { userId: saved.captainId },
      });
      const { clubName } = await this.settings.get();
      await this.push.sendEach(subs, (sub) => ({
        title: clubName,
        body: PUSH_TEXT[sub.locale === 'ru' || sub.locale === 'en' ? sub.locale : 'ky'](
          team.name,
          dto.total,
          dto.max,
        ),
        url: `/cleanliness?week=${weekStartOf(date)}`,
        tag: `cleanliness-${teamId}-${date}`,
      }));
    }
    return dto;
  }

  // ---------- Categories (administrator) ----------

  private categoryDto(c: {
    id: string;
    label: string;
    section: string | null;
    maxScore: number;
    sortOrder: number;
    isActive: boolean;
  }): CleanlinessCategoryDto {
    return {
      id: c.id,
      label: c.label,
      section: c.section,
      maxScore: c.maxScore,
      sortOrder: c.sortOrder,
      isActive: c.isActive,
    };
  }

  async categories(): Promise<CleanlinessCategoryDto[]> {
    const rows = await this.prisma.cleanlinessCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
    return rows.map((c) => this.categoryDto(c));
  }

  async createCategory(
    actor: AuthUser,
    input: CreateCleanlinessCategoryRequest,
  ): Promise<CleanlinessCategoryDto> {
    const last = await this.prisma.cleanlinessCategory.aggregate({ _max: { sortOrder: true } });
    const c = await this.prisma.cleanlinessCategory.create({
      data: {
        label: input.label,
        section: input.section ?? null,
        maxScore: input.maxScore,
        sortOrder: input.sortOrder ?? (last._max.sortOrder ?? 0) + 10,
        isActive: input.isActive ?? true,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      action: 'CLEANLINESS_CATEGORY_CREATED',
      entity: 'CleanlinessCategory',
      entityId: c.id,
      payload: { ...input },
    });
    return this.categoryDto(c);
  }

  async updateCategory(
    actor: AuthUser,
    id: string,
    input: UpdateCleanlinessCategoryRequest,
  ): Promise<CleanlinessCategoryDto> {
    const found = await this.prisma.cleanlinessCategory.findUnique({ where: { id } });
    if (!found) throw notFound();
    const c = await this.prisma.cleanlinessCategory.update({ where: { id }, data: input });
    await this.audit.log({
      actorId: actor.id,
      action: 'CLEANLINESS_CATEGORY_UPDATED',
      entity: 'CleanlinessCategory',
      entityId: id,
      payload: { ...input },
    });
    return this.categoryDto(c);
  }

  /** Adds the items of the standard form that are not in the list yet; safe to repeat. */
  async loadPreset(actor: AuthUser): Promise<{ added: number }> {
    const existing = await this.prisma.cleanlinessCategory.findMany({
      select: { section: true, label: true, sortOrder: true },
    });
    const have = new Set(existing.map((c) => `${c.section ?? ''}\u0000${c.label}`));
    let order = existing.reduce((m, c) => Math.max(m, c.sortOrder), 0);
    const data: Array<{ section: string; label: string; maxScore: number; sortOrder: number }> = [];
    for (const room of CLEANLINESS_PRESET) {
      for (const label of room.items) {
        if (have.has(`${room.section}\u0000${label}`)) continue;
        order += 10;
        data.push({ section: room.section, label, maxScore: PRESET_MAX_SCORE, sortOrder: order });
      }
    }
    if (data.length > 0) await this.prisma.cleanlinessCategory.createMany({ data });
    await this.audit.log({
      actorId: actor.id,
      action: 'CLEANLINESS_CATEGORY_CREATED',
      entity: 'CleanlinessCategory',
      entityId: null,
      payload: { preset: true, added: data.length },
    });
    return { added: data.length };
  }
}
