import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import {
  type CreateMemberRequest,
  createMemberRequestSchema,
  type CreateUserResponse,
  type IssuedCredentials,
  type ResetPasswordRequest,
  resetPasswordRequestSchema,
  type DayDto,
  type IsoDate,
  type SaveDayRequest,
  saveDayRequestSchema,
  type TeamResponse,
  type WeekDto,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { IdPipe, IsoDatePipe, ZodPipe } from '../common/zod.pipe';
import { DailyService } from '../daily/daily.service';
import { ManageService } from '../manage/manage.service';
import { TeamService } from './team.service';

/** The captain's own team: overview and days of its members (and of the captain). */
@Controller('team')
@Roles('CAPTAIN')
export class TeamController {
  constructor(
    private readonly team: TeamService,
    private readonly daily: DailyService,
    private readonly access: AccessService,
    private readonly manage: ManageService,
  ) {}

  @Get()
  get(@CurrentUser() user: AuthUser): Promise<TeamResponse> {
    return this.team.forCaptain(user);
  }

  @Post('members')
  createMember(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createMemberRequestSchema)) body: CreateMemberRequest,
  ): Promise<CreateUserResponse> {
    return this.team.createMember(user, body);
  }

  /** A captain deletes a member of their own team for good; the login becomes free. */
  @Delete('members/:id')
  async removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id', IdPipe) id: string,
  ): Promise<{ ok: true }> {
    await this.manage.remove(user, id);
    return { ok: true };
  }

  @Post('members/:id/reset-password')
  @HttpCode(200)
  resetMemberPassword(
    @CurrentUser() user: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(resetPasswordRequestSchema)) body: ResetPasswordRequest,
  ): Promise<IssuedCredentials> {
    return this.team.resetMemberPassword(user, id, body.password);
  }

  @Get('members/:id/week/:weekStart')
  async getWeek(
    @CurrentUser() user: AuthUser,
    @Param('id', IdPipe) id: string,
    @Param('weekStart', IsoDatePipe) weekStart: IsoDate,
  ): Promise<WeekDto> {
    const member = await this.access.teamMember(user, id);
    return this.daily.getWeek(user, member, weekStart, 'team');
  }

  @Get('members/:id/daily/:date')
  async getDay(
    @CurrentUser() user: AuthUser,
    @Param('id', IdPipe) id: string,
    @Param('date', IsoDatePipe) date: IsoDate,
  ): Promise<DayDto> {
    const member = await this.access.teamMember(user, id);
    return this.daily.getDay(user, member, date, 'team');
  }

  @Put('members/:id/daily/:date')
  async saveDay(
    @CurrentUser() user: AuthUser,
    @Param('id', IdPipe) id: string,
    @Param('date', IsoDatePipe) date: IsoDate,
    @Body(new ZodPipe(saveDayRequestSchema)) body: SaveDayRequest,
  ): Promise<DayDto> {
    const member = await this.access.teamMember(user, id);
    return this.daily.saveDay(user, member, date, body, 'team');
  }
}
