import { HttpStatus, Injectable } from '@nestjs/common';
import { type PushSubscription } from '@club/db';
import {
  type PushPayload,
  type PushSubscriptionRequest,
  pushSubscriptionRequestSchema,
} from '@club/shared';
import { type z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { PushSender, type PushTarget } from './push-sender';
import { reminderText, type ReminderKind } from './texts';

type ParsedSubscription = z.output<typeof pushSubscriptionRequestSchema>;

function targetOf(sub: PushSubscription): PushTarget {
  const keys = sub.keys as { p256dh?: string; auth?: string };
  return { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh ?? '', auth: keys.auth ?? '' } };
}

@Injectable()
export class PushService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: PushSender,
    private readonly settings: SettingsService,
  ) {}

  get configured(): boolean {
    return this.sender.configured;
  }

  /** One row per device; a device signed in by another user moves to that user. */
  async subscribe(user: AuthUser, input: PushSubscriptionRequest): Promise<void> {
    const data = input as ParsedSubscription;
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: data.endpoint },
      create: { userId: user.id, endpoint: data.endpoint, keys: data.keys, locale: data.locale },
      update: { userId: user.id, keys: data.keys, locale: data.locale },
    });
  }

  async unsubscribe(user: AuthUser, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
  }

  async sendTest(user: AuthUser): Promise<number> {
    if (!this.sender.configured) {
      throw new ApiError(HttpStatus.CONFLICT, 'PUSH_NOT_CONFIGURED', 'VAPID keys are not set');
    }
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId: user.id } });
    return this.deliver(subs, () => 'test');
  }

  /**
   * Sends a reminder to the given subscriptions in the language of each device.
   * Returns how many were accepted by the push services.
   */
  async deliver(
    subs: PushSubscription[],
    kindOf: (sub: PushSubscription) => ReminderKind,
  ): Promise<number> {
    if (!this.sender.configured || subs.length === 0) return 0;
    const { clubName } = await this.settings.get();
    return this.sendEach(subs, (sub) => {
      const kind = kindOf(sub);
      return {
        title: clubName,
        body: reminderText(sub.locale, kind),
        url: '/today',
        tag: kind === 'test' ? 'test' : 'daily-reminder',
      };
    });
  }

  /** Sends one payload per subscription; gone ones (404/410) are removed. */
  async sendEach(
    subs: PushSubscription[],
    payloadOf: (sub: PushSubscription) => PushPayload,
  ): Promise<number> {
    if (!this.sender.configured || subs.length === 0) return 0;
    let sent = 0;
    const gone: string[] = [];
    await Promise.all(
      subs.map(async (sub) => {
        const status = await this.sender.send(targetOf(sub), payloadOf(sub));
        if (status === 404 || status === 410) gone.push(sub.id);
        else if (status >= 200 && status < 300) sent += 1;
      }),
    );
    if (gone.length > 0) {
      await this.prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
    }
    return sent;
  }
}
