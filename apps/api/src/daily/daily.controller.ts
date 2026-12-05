import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import {
  type DailyRangeResponse,
  dailyRangeQuerySchema,
  type DayDto,
  type IsoDate,
  type SaveDayRequest,
  saveDayRequestSchema,
  type WeekDto,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { forbidden } from '../common/api-error';
import { IsoDatePipe, ZodPipe } from '../common/zod.pipe';
import { DailyService } from './daily.service';

/** The own diary of whoever keeps one. Writes: any day of the current week up to today. */
@Controller('daily')
export class DailyController {
  constructor(
    private readonly daily: DailyService,
    private readonly access: AccessService,
  ) {}

  private assertTracks(user: AuthUser): void {
    if (!user.tracksDaily) throw forbidden('FORBIDDEN', 'This user keeps no diary');
  }

  @Get()
  range(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(dailyRangeQuerySchema)) query: { from: IsoDate; to: IsoDate },
  ): Promise<DailyRangeResponse> {
    this.assertTracks(user);
    return this.daily.range(user.id, query.from, query.to);
  }

  @Get('week/:weekStart')
  async week(
    @CurrentUser() user: AuthUser,
    @Param('weekStart', IsoDatePipe) weekStart: IsoDate,
  ): Promise<WeekDto> {
    this.assertTracks(user);
    const owner = await this.access.visibleUser(user, user.id);
    return this.daily.getWeek(user, owner, weekStart, 'self');
  }

  @Get(':date')
  async get(
    @CurrentUser() user: AuthUser,
    @Param('date', IsoDatePipe) date: IsoDate,
  ): Promise<DayDto> {
    this.assertTracks(user);
    const owner = await this.access.visibleUser(user, user.id);
    return this.daily.getDay(user, owner, date, 'self');
  }

  @Put(':date')
  async save(
    @CurrentUser() user: AuthUser,
    @Param('date', IsoDatePipe) date: IsoDate,
    @Body(new ZodPipe(saveDayRequestSchema)) body: SaveDayRequest,
  ): Promise<DayDto> {
    this.assertTracks(user);
    const owner = await this.access.visibleUser(user, user.id);
    return this.daily.saveDay(user, owner, date, body, 'self');
  }
}
