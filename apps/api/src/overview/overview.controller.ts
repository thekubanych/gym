import { Controller, Get, Query } from '@nestjs/common';
import { type IsoDate, overviewQuerySchema, type OverviewResponse } from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { OverviewService } from './overview.service';

@Controller('overview')
@Roles('COACH', 'HEAD_COACH', 'ADMIN')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  get(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(overviewQuerySchema))
    query: { date?: IsoDate; coachId?: string; teamId?: string },
  ): Promise<OverviewResponse> {
    return this.overview.get(user, query);
  }
}
