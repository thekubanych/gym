import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import {
  type IsoDate,
  type PlanDto,
  planQuerySchema,
  type SavePlanRequest,
  savePlanRequestSchema,
  type TeamListItemDto,
} from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { IsoDatePipe, ZodPipe } from '../common/zod.pipe';
import { PlansService } from './plans.service';

/** The weekly plan: read by the team and those above it, written by its captain. */
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get('teams')
  teams(@CurrentUser() user: AuthUser): Promise<TeamListItemDto[]> {
    return this.plans.teams(user);
  }

  @Get(':weekStart')
  get(
    @CurrentUser() user: AuthUser,
    @Param('weekStart', IsoDatePipe) weekStart: IsoDate,
    @Query(new ZodPipe(planQuerySchema)) query: { teamId?: string },
  ): Promise<PlanDto> {
    return this.plans.get(user, weekStart, query.teamId);
  }

  @Put(':weekStart')
  save(
    @CurrentUser() user: AuthUser,
    @Param('weekStart', IsoDatePipe) weekStart: IsoDate,
    @Query(new ZodPipe(planQuerySchema)) query: { teamId?: string },
    @Body(new ZodPipe(savePlanRequestSchema)) body: SavePlanRequest,
  ): Promise<PlanDto> {
    return this.plans.save(user, weekStart, query.teamId, body);
  }
}
