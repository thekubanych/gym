import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@club/db';
import { isoDateToUtcDate, timeInTimeZone, todayInTimeZone } from '@club/shared';
import { ClockService } from '../common/clock.service';
import { ENV, type Env } from '../config/env';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { PushService } from './push.service';

export type ReminderRun = { kind: 'first' | 'second' | null; sent: number; skipped?: boolean };

/**
 * Evening reminders: at the first time everyone who keeps a diary,
 * at the second time only those whose day is not filled. Times are club settings.
 */
@Injectable()
export class ReminderService {
  private readonly logger = new Logger('ReminderService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly push: PushService,
    private readonly plans: PlansService,
    private readonly clock: ClockService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'reminders' })
  async onMinute(): Promise<void> {
    if (!this.env.REMINDERS_ENABLED) return;
    try {
      const run = await this.tick();
      if (run.kind && !run.skipped) this.logger.log(`Reminder ${run.kind}: ${run.sent} sent`);
    } catch (err) {
      this.logger.error(err instanceof Error ? err.stack : String(err));
    }
  }

  async tick(): Promise<ReminderRun> {
    const settings = await this.settings.get();
    const now = this.clock.now();
    const time = timeInTimeZone(settings.timeZone, now);
    const today = todayInTimeZone(settings.timeZone, now);
    const kind =
      time === settings.reminderFirstTime
        ? 'first'
        : time === settings.reminderSecondTime
          ? 'second'
          : null;
    if (!kind) return { kind: null, sent: 0 };

    // One run per reminder and day, even with several API instances.
    try {
      await this.prisma.jobRun.create({ data: { key: `reminder:${kind}:${today}` } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { kind, sent: 0, skipped: true };
      }
      throw err;
    }

    const users = await this.prisma.user.findMany({
      where: { isActive: true, tracksDaily: true, pushSubscriptions: { some: {} } },
      select: {
        id: true,
        role: true,
        captainOf: { select: { id: true } },
        pushSubscriptions: true,
        dailyLogs: { where: { date: isoDateToUtcDate(today) }, select: { status: true } },
      },
    });

    const recipients = users.filter(
      (u) => kind === 'first' || (u.dailyLogs[0]?.status ?? 'NOT_FILLED') === 'NOT_FILLED',
    );

    let sent = 0;
    for (const u of recipients) {
      let withPlan = false;
      if (u.role === 'CAPTAIN' && u.captainOf) {
        const marks = await this.plans.todayMarks(u.captainOf.id, today);
        withPlan = marks.marked < marks.total;
      }
      sent += await this.push.deliver(u.pushSubscriptions, () =>
        withPlan ? 'dailyAndPlan' : 'daily',
      );
    }
    return { kind, sent };
  }
}
