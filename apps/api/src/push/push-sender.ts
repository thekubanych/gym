import { Inject, Injectable, Logger } from '@nestjs/common';
import { type PushPayload } from '@club/shared';
import webpush, { WebPushError } from 'web-push';
import { ENV, type Env } from '../config/env';

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Delivery of one notification; replaced by a fake in tests. */
export abstract class PushSender {
  abstract readonly configured: boolean;
  /** Resolves with the HTTP status of the push service. */
  abstract send(target: PushTarget, payload: PushPayload): Promise<number>;
}

const TTL_SECONDS = 4 * 60 * 60;

@Injectable()
export class WebPushSender extends PushSender {
  readonly configured: boolean;
  private readonly logger = new Logger('WebPushSender');

  constructor(@Inject(ENV) env: Env) {
    super();
    this.configured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
    if (this.configured) {
      webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    }
  }

  async send(target: PushTarget, payload: PushPayload): Promise<number> {
    try {
      const res = await webpush.sendNotification(target, JSON.stringify(payload), {
        TTL: TTL_SECONDS,
        urgency: 'normal',
      });
      return res.statusCode;
    } catch (err) {
      if (err instanceof WebPushError) return err.statusCode;
      this.logger.warn(`Push delivery failed: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  }
}
