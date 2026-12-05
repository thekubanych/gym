import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type CleanlinessCategoryDto,
  type CleanlinessCheckDto,
  cleanlinessQuerySchema,
  cleanlinessTeamQuerySchema,
  type CleanlinessTeamResponse,
  type CleanlinessWeekResponse,
  type CreateCleanlinessCategoryRequest,
  createCleanlinessCategorySchema,
  type IsoDate,
  type SaveCleanlinessRequest,
  saveCleanlinessRequestSchema,
  type UpdateCleanlinessCategoryRequest,
  updateCleanlinessCategorySchema,
} from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { IdPipe, IsoDatePipe, ZodPipe } from '../common/zod.pipe';
import { CleanlinessService } from './cleanliness.service';

@Controller()
export class CleanlinessController {
  constructor(private readonly cleanliness: CleanlinessService) {}

  @Get('cleanliness')
  @Roles('INSPECTOR', 'CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
  week(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(cleanlinessQuerySchema)) query: { weekStart?: IsoDate },
  ): Promise<CleanlinessWeekResponse> {
    return this.cleanliness.week(user, query.weekStart);
  }

  /** All checks of one team in a month (the table of one captain's house). */
  @Get('cleanliness/team/:teamId')
  @Roles('INSPECTOR', 'CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
  teamMonth(
    @CurrentUser() user: AuthUser,
    @Param('teamId', IdPipe) teamId: string,
    @Query(new ZodPipe(cleanlinessTeamQuerySchema)) query: { date?: IsoDate },
  ): Promise<CleanlinessTeamResponse> {
    return this.cleanliness.teamMonth(user, teamId, query.date);
  }

  /** Scores of one team on one check day; an empty list removes the check. */
  @Put('cleanliness/:teamId/:date')
  @Roles('INSPECTOR', 'ADMIN')
  async save(
    @CurrentUser() user: AuthUser,
    @Param('teamId', IdPipe) teamId: string,
    @Param('date', IsoDatePipe) date: IsoDate,
    @Body(new ZodPipe(saveCleanlinessRequestSchema)) body: SaveCleanlinessRequest,
  ): Promise<{ check: CleanlinessCheckDto | null }> {
    return { check: await this.cleanliness.save(user, teamId, date, body) };
  }

  @Get('admin/cleanliness-categories')
  @Roles('ADMIN')
  categories(): Promise<CleanlinessCategoryDto[]> {
    return this.cleanliness.categories();
  }

  @Post('admin/cleanliness-categories')
  @Roles('ADMIN')
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createCleanlinessCategorySchema)) body: CreateCleanlinessCategoryRequest,
  ): Promise<CleanlinessCategoryDto> {
    return this.cleanliness.createCategory(user, body);
  }

  @Post('admin/cleanliness-categories/preset')
  @Roles('ADMIN')
  preset(@CurrentUser() user: AuthUser): Promise<{ added: number }> {
    return this.cleanliness.loadPreset(user);
  }

  @Patch('admin/cleanliness-categories/:id')
  @Roles('ADMIN')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(updateCleanlinessCategorySchema)) body: UpdateCleanlinessCategoryRequest,
  ): Promise<CleanlinessCategoryDto> {
    return this.cleanliness.updateCategory(user, id, body);
  }
}
