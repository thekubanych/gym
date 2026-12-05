import { HttpStatus, Injectable } from '@nestjs/common';
import { type DailyEntry, type Exercise, type Prisma } from '@club/db';
import {
  addDays,
  computeDay,
  computeWeekToDate,
  DAILY_OFFLINE_GRACE_HOURS,
  type DailyRangeResponse,
  type DayDto,
  type DayRowDto,
  type IsoDate,
  isoDateToUtcDate,
  type SaveDayRequest,
  startOfDayInstant,
  todayInTimeZone,
  utcDateToIsoDate,
  weekDates,
  type WeekDto,
  weekStartOf,
} from '@club/shared';
import { AccessService, type DayEditMode, type ScopedUser } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { type AuthUser } from '../auth/auth.types';
import { ApiError, badRequest } from '../common/api-error';
import { ClockService } from '../common/clock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const personSelect = { id: true, firstName: true, lastName: true } as const;
const HOUR_MS = 60 * 60 * 1000;
const MAX_RANGE_DAYS = 400;

type EntryWithAuthor = Prisma.DailyEntryGetPayload<{
  include: { enteredBy: { select: typeof personSelect } };
}>;

/** Parameters of an exercise for a day: the entry snapshot if there is one. */
function scoringOf(
  exercise: Exercise,
  entry: { minValueSnapshot: number; pointsPerUnitSnapshot: number } | undefined,
) {
  return {
    id: exercise.id,
    minValue: entry ? entry.minValueSnapshot : exercise.minValue,
    pointsPerUnit: entry ? entry.pointsPerUnitSnapshot : exercise.pointsPerUnit,
    fullValue: exercise.fullValue,
    isActive: exercise.isActive,
  };
}

@Injectable()
export class DailyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  private async context() {
    const settings = await this.settings.get();
    const now = this.clock.now();
    const today = todayInTimeZone(settings.timeZone, now);
    return { settings, now, today, editFrom: this.settings.editFrom(today, settings) };
  }

  private exercises(): Promise<Exercise[]> {
    return this.prisma.exercise.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] });
  }

  async getDay(
    viewer: AuthUser,
    owner: ScopedUser,
    date: IsoDate,
    mode: DayEditMode,
  ): Promise<DayDto> {
    const ctx = await this.context();
    const [exercises, log] = await Promise.all([
      this.exercises(),
      this.prisma.dailyLog.findUnique({
        where: { userId_date: { userId: owner.id, date: isoDateToUtcDate(date) } },
        include: { entries: { include: { enteredBy: { select: personSelect } } } },
      }),
    ]);
    const editable = this.access.canEditDay(mode, viewer, owner, date, ctx);
    return this.toDto(owner, date, exercises, log, editable);
  }

  /** The seven days of the week starting at `weekStart` (a Monday), for the weekly table. */
  async getWeek(
    viewer: AuthUser,
    owner: ScopedUser,
    weekStart: IsoDate,
    mode: DayEditMode,
  ): Promise<WeekDto> {
    if (weekStartOf(weekStart) !== weekStart) {
      throw badRequest('VALIDATION', 'A week starts on Monday');
    }
    const ctx = await this.context();
    const dates = weekDates(weekStart);
    const [exercises, logs] = await Promise.all([
      this.exercises(),
      this.prisma.dailyLog.findMany({
        where: {
          userId: owner.id,
          date: { gte: isoDateToUtcDate(dates[0]!), lte: isoDateToUtcDate(dates[6]!) },
        },
        include: { entries: { include: { enteredBy: { select: personSelect } } } },
      }),
    ]);
    const byDate = new Map(logs.map((l) => [utcDateToIsoDate(l.date), l]));
    return {
      user: { id: owner.id, firstName: owner.firstName, lastName: owner.lastName },
      weekStart,
      dates,
      today: ctx.today,
      days: dates.map((date) =>
        this.toDto(
          owner,
          date,
          exercises,
          byDate.get(date) ?? null,
          this.access.canEditDay(mode, viewer, owner, date, ctx),
        ),
      ),
    };
  }

  async saveDay(
    actor: AuthUser,
    owner: ScopedUser,
    date: IsoDate,
    input: SaveDayRequest,
    mode: DayEditMode,
  ): Promise<DayDto> {
    const ctx = await this.context();
    if (date > ctx.today) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'DATE_IN_FUTURE', 'The day has not come yet');
    }
    const allowed =
      this.access.canEditDay(mode, actor, owner, date, ctx) ||
      (mode === 'self' &&
        actor.id === owner.id &&
        owner.tracksDaily &&
        this.withinOfflineGrace(
          date,
          ctx.today,
          input.clientChangedAt,
          ctx.now,
          ctx.settings.timeZone,
        ));
    if (!allowed) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'DAY_CLOSED', 'This day can no longer be changed');
    }

    const exercises = await this.exercises();
    const byId = new Map(exercises.map((e) => [e.id, e]));
    const values = new Map<string, number>();
    for (const v of input.values) {
      if (!byId.has(v.exerciseId)) throw badRequest('UNKNOWN_EXERCISE', 'Unknown exercise');
      values.set(v.exerciseId, v.value);
    }

    await this.prisma.$transaction(async (tx) => {
      // Statuses of a week depend on each other (the minimum is weekly), so saves of one
      // person run one after another: lock the person first.
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${owner.id}::uuid FOR UPDATE`;
      const log = await tx.dailyLog.upsert({
        where: { userId_date: { userId: owner.id, date: isoDateToUtcDate(date) } },
        create: { userId: owner.id, date: isoDateToUtcDate(date) },
        update: { updatedAt: ctx.now },
      });
      const existing = new Map(
        (await tx.dailyEntry.findMany({ where: { dailyLogId: log.id } })).map((e) => [
          e.exerciseId,
          e,
        ]),
      );

      const changed: Array<{ exerciseId: string; from: number; to: number }> = [];
      for (const [exerciseId, value] of values) {
        const exercise = byId.get(exerciseId)!;
        const current = existing.get(exerciseId);
        if (current ? current.value === value : value === 0 || !exercise.isActive) continue;
        // A new value takes the dictionary as it is now; untouched values keep their snapshot.
        const data = {
          value,
          points: value * exercise.pointsPerUnit,
          pointsPerUnitSnapshot: exercise.pointsPerUnit,
          minValueSnapshot: exercise.minValue,
          enteredById: actor.id,
          enteredAt: ctx.now,
        };
        const saved = current
          ? await tx.dailyEntry.update({ where: { id: current.id }, data })
          : await tx.dailyEntry.create({ data: { ...data, dailyLogId: log.id, exerciseId } });
        existing.set(exerciseId, saved);
        changed.push({ exerciseId, from: current?.value ?? 0, to: value });
      }

      const scoring = exercises
        .filter((e) => e.isActive || existing.has(e.id))
        .map((e) => scoringOf(e, existing.get(e.id)));
      const result = computeDay(
        scoring,
        Object.fromEntries([...existing.values()].map((e) => [e.exerciseId, e.value])),
      );
      await tx.dailyLog.update({
        where: { id: log.id },
        data: { totalPoints: result.totalPoints },
      });
      await this.restatusWeek(tx, owner.id, date, exercises);

      if (changed.length > 0 && (actor.id !== owner.id || date !== ctx.today)) {
        await this.audit.log(
          {
            actorId: actor.id,
            action: actor.id === owner.id ? 'DAY_SAVED_PAST' : 'DAY_SAVED_FOR_OTHER',
            entity: 'DailyLog',
            entityId: log.id,
            payload: { userId: owner.id, date, mode, changes: changed },
          },
          tx,
        );
      }
    });

    return this.getDay(actor, owner, date, mode);
  }

  /**
   * The minimum is weekly: each filled day carries the status of its week so far
   * (Wednesday up to that day), so a change of one day changes the days after it.
   * The minimum of an exercise is the snapshot of its latest entry so far, or the dictionary.
   */
  private async restatusWeek(
    tx: Prisma.TransactionClient,
    userId: string,
    date: IsoDate,
    exercises: Exercise[],
  ): Promise<void> {
    const start = weekStartOf(date);
    const logs = await tx.dailyLog.findMany({
      where: {
        userId,
        date: { gte: isoDateToUtcDate(start), lte: isoDateToUtcDate(addDays(start, 6)) },
      },
      include: { entries: true },
      orderBy: { date: 'asc' },
    });
    const latest = new Map<string, DailyEntry>();
    const days: Array<Record<string, number>> = [];
    for (const log of logs) {
      for (const e of log.entries) latest.set(e.exerciseId, e);
      days.push(Object.fromEntries(log.entries.map((e) => [e.exerciseId, e.value])));
      const scoring = exercises
        .filter((e) => e.isActive || latest.has(e.id))
        .map((e) => scoringOf(e, latest.get(e.id)));
      const { status } = computeWeekToDate(scoring, days);
      if (status !== log.status) {
        await tx.dailyLog.update({ where: { id: log.id }, data: { status } });
      }
    }
  }

  /** Days of a user in a date range, for the history calendar. */
  async range(userId: string, from: IsoDate, to: IsoDate): Promise<DailyRangeResponse> {
    const ctx = await this.context();
    if (
      isoDateToUtcDate(to).getTime() - isoDateToUtcDate(from).getTime() >
      MAX_RANGE_DAYS * 24 * HOUR_MS
    ) {
      throw badRequest('VALIDATION', `The range is limited to ${MAX_RANGE_DAYS} days`);
    }
    const logs = await this.prisma.dailyLog.findMany({
      where: { userId, date: { gte: isoDateToUtcDate(from), lte: isoDateToUtcDate(to) } },
      orderBy: { date: 'asc' },
      select: {
        date: true,
        status: true,
        totalPoints: true,
        entries: { where: { enteredById: { not: userId } }, select: { id: true }, take: 1 },
      },
    });
    return {
      from,
      to,
      today: ctx.today,
      days: logs.map((l) => ({
        date: utcDateToIsoDate(l.date),
        status: l.status,
        totalPoints: l.totalPoints,
        enteredByOther: l.entries.length > 0,
      })),
    };
  }

  /**
   * An own-day edit made on the device before midnight may still arrive
   * within the grace period after it (offline queue).
   */
  withinOfflineGrace(
    date: IsoDate,
    today: IsoDate,
    clientChangedAt: string | undefined,
    now: Date,
    timeZone: string,
  ): boolean {
    if (!clientChangedAt || addDays(date, 1) !== today) return false;
    const midnight = startOfDayInstant(today, timeZone);
    const changedAt = new Date(clientChangedAt);
    if (Number.isNaN(changedAt.getTime())) return false;
    if (changedAt >= midnight || changedAt < startOfDayInstant(date, timeZone)) return false;
    return now.getTime() - midnight.getTime() <= DAILY_OFFLINE_GRACE_HOURS * HOUR_MS;
  }

  private toDto(
    owner: ScopedUser,
    date: IsoDate,
    exercises: Exercise[],
    log: (Prisma.DailyLogGetPayload<object> & { entries: EntryWithAuthor[] }) | null,
    editable: boolean,
  ): DayDto {
    const entries = new Map((log?.entries ?? []).map((e) => [e.exerciseId, e]));
    const shown = exercises.filter((e) => e.isActive || entries.has(e.id));
    const scoring = shown.map((e) => scoringOf(e, entries.get(e.id)));
    const values = Object.fromEntries(shown.map((e) => [e.id, entries.get(e.id)?.value ?? 0]));
    const result = computeDay(scoring, values);

    const rows: DayRowDto[] = shown.map((e, i) => {
      const entry = entries.get(e.id);
      const params = scoring[i]!;
      return {
        exerciseId: e.id,
        code: e.code,
        label: e.label,
        sortOrder: e.sortOrder,
        isActive: e.isActive,
        minValue: params.minValue,
        pointsPerUnit: params.pointsPerUnit,
        fullValue: e.fullValue,
        value: entry?.value ?? 0,
        points: entry?.points ?? 0,
        enteredBy: entry ? entry.enteredBy : null,
        enteredAt: entry ? entry.enteredAt.toISOString() : null,
      };
    });

    return {
      user: { id: owner.id, firstName: owner.firstName, lastName: owner.lastName },
      date,
      // The stored result is the truth for saved days; the dictionary may have changed since.
      status: log ? log.status : result.status,
      totalPoints: log ? log.totalPoints : result.totalPoints,
      minReachedCount: result.minReachedCount,
      activeCount: result.activeCount,
      fullNormEnabled: result.fullNormEnabled,
      rows,
      editable,
      enteredByOther: (log?.entries ?? []).some((e) => e.enteredById !== owner.id),
      updatedAt: log ? log.updatedAt.toISOString() : null,
    };
  }
}
