import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  type NoticeAudienceResponse,
  type NoticesResponse,
  type SendNoticeRequest,
  sendNoticeRequestSchema,
  type SendNoticeResponse,
  type SentNoticeDto,
} from '@club/shared';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { NoticesService } from './notices.service';

const markReadSchema = z.object({ ids: z.array(z.uuid()).max(200).optional() });

/** Notices: everyone reads their own; captains, coaches, the head coach and the administrator send. */
@Controller('notices')
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  inbox(@CurrentUser() user: AuthUser): Promise<NoticesResponse> {
    return this.notices.inbox(user);
  }

  @Post('read')
  @HttpCode(200)
  async read(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(markReadSchema)) body: { ids?: string[] },
  ): Promise<{ updated: number }> {
    return { updated: await this.notices.markRead(user, body.ids) };
  }

  @Get('audience')
  @Roles('CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
  audience(@CurrentUser() user: AuthUser): Promise<NoticeAudienceResponse> {
    return this.notices.audience(user);
  }

  @Get('sent')
  @Roles('CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
  sent(@CurrentUser() user: AuthUser): Promise<SentNoticeDto[]> {
    return this.notices.sent(user);
  }

  @Post()
  @Roles('CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
  send(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(sendNoticeRequestSchema)) body: SendNoticeRequest,
  ): Promise<SendNoticeResponse> {
    return this.notices.send(user, body);
  }
}
