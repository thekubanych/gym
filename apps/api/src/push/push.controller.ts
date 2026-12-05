import { Body, Controller, Delete, HttpCode, Post } from '@nestjs/common';
import {
  type PushSubscriptionRequest,
  pushSubscriptionRequestSchema,
  pushUnsubscribeRequestSchema,
} from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { PushService } from './push.service';

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Post('subscriptions')
  @HttpCode(200)
  async subscribe(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(pushSubscriptionRequestSchema)) body: PushSubscriptionRequest,
  ): Promise<{ ok: true }> {
    await this.push.subscribe(user, body);
    return { ok: true };
  }

  @Delete('subscriptions')
  async unsubscribe(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(pushUnsubscribeRequestSchema)) body: { endpoint: string },
  ): Promise<{ ok: true }> {
    await this.push.unsubscribe(user, body.endpoint);
    return { ok: true };
  }

  /** Sends a test notification to the caller's own devices. */
  @Post('test')
  @HttpCode(200)
  async test(@CurrentUser() user: AuthUser): Promise<{ sent: number }> {
    return { sent: await this.push.sendTest(user) };
  }
}
