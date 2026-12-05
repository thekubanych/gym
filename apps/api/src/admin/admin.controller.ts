import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type AdminTeamDto,
  type AdminUserDto,
  adminUsersQuerySchema,
  type ResetPasswordRequest,
  resetPasswordRequestSchema,
  type ClubSettings,
  clubSettingsSchema,
  type CreateExerciseRequest,
  createExerciseRequestSchema,
  type CreatePlanItemRequest,
  createPlanItemRequestSchema,
  createTeamRequestSchema,
  type CreateUserRequest,
  createUserRequestSchema,
  type CreateUserResponse,
  type DayDto,
  type ExerciseDto,
  type IsoDate,
  type IssuedCredentials,
  type PlanItemDto,
  type Role,
  type SaveDayRequest,
  saveDayRequestSchema,
  type StructureResponse,
  type UpdateExerciseRequest,
  updateExerciseRequestSchema,
  type UpdatePlanItemRequest,
  updatePlanItemRequestSchema,
  updateTeamRequestSchema,
  type UpdateUserRequest,
  updateUserRequestSchema,
  type WeekDto,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { IdPipe, IsoDatePipe, ZodPipe } from '../common/zod.pipe';
import { DailyService } from '../daily/daily.service';
import { SettingsService } from '../settings/settings.service';
import { AdminDictionariesService } from './admin-dictionaries.service';
import { AdminTeamsService } from './admin-teams.service';
import { AdminUsersService } from './admin-users.service';

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(
    private readonly users: AdminUsersService,
    private readonly teams: AdminTeamsService,
    private readonly dictionaries: AdminDictionariesService,
    private readonly settings: SettingsService,
    private readonly daily: DailyService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  // ----- Users -----

  @Get('users')
  listUsers(
    @Query(new ZodPipe(adminUsersQuerySchema))
    query: {
      q?: string;
      role?: Role;
      includeInactive: boolean;
    },
  ): Promise<AdminUserDto[]> {
    return this.users.list(query);
  }

  @Post('users')
  createUser(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodPipe(createUserRequestSchema)) body: CreateUserRequest,
  ): Promise<CreateUserResponse> {
    return this.users.create(actor, body);
  }

  @Patch('users/:id')
  updateUser(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(updateUserRequestSchema)) body: UpdateUserRequest,
  ): Promise<AdminUserDto> {
    return this.users.update(actor, id, body);
  }

  /** Without `permanent`: soft delete, the history stays and sign-in is closed. */
  @Delete('users/:id')
  async deleteUser(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Query('permanent') permanent?: string,
  ): Promise<AdminUserDto | { ok: true }> {
    if (permanent === 'true') {
      await this.users.deletePermanently(actor, id);
      return { ok: true };
    }
    return this.users.deactivate(actor, id);
  }

  @Post('users/:id/reset-password')
  @HttpCode(200)
  resetPassword(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(resetPasswordRequestSchema)) body: ResetPasswordRequest,
  ): Promise<IssuedCredentials> {
    return this.users.resetPassword(actor, id, body.password);
  }

  @Get('users/:id/week/:weekStart')
  async getWeek(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Param('weekStart', IsoDatePipe) weekStart: IsoDate,
  ): Promise<WeekDto> {
    const owner = await this.access.visibleUser(actor, id);
    return this.daily.getWeek(actor, owner, weekStart, 'admin');
  }

  @Get('users/:id/daily/:date')
  async getDay(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Param('date', IsoDatePipe) date: IsoDate,
  ): Promise<DayDto> {
    const owner = await this.access.visibleUser(actor, id);
    return this.daily.getDay(actor, owner, date, 'admin');
  }

  @Put('users/:id/daily/:date')
  async saveDay(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Param('date', IsoDatePipe) date: IsoDate,
    @Body(new ZodPipe(saveDayRequestSchema)) body: SaveDayRequest,
  ): Promise<DayDto> {
    const owner = await this.access.visibleUser(actor, id);
    return this.daily.saveDay(actor, owner, date, body, 'admin');
  }

  // ----- Teams and structure -----

  @Get('teams')
  listTeams(): Promise<AdminTeamDto[]> {
    return this.teams.list();
  }

  @Post('teams')
  createTeam(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodPipe(createTeamRequestSchema)) body: { name: string; coachId?: string | null },
  ): Promise<AdminTeamDto> {
    return this.teams.create(actor, body);
  }

  @Patch('teams/:id')
  updateTeam(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(updateTeamRequestSchema)) body: { name?: string; coachId?: string | null },
  ): Promise<AdminTeamDto> {
    return this.teams.update(actor, id, body);
  }

  @Delete('teams/:id')
  async removeTeam(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Query('deletePlans') deletePlans?: string,
  ): Promise<{ ok: true }> {
    await this.teams.remove(actor, id, deletePlans === 'true');
    return { ok: true };
  }

  @Get('structure')
  structure(): Promise<StructureResponse> {
    return this.teams.structure();
  }

  // ----- Dictionaries -----

  @Get('exercises')
  exercises(): Promise<ExerciseDto[]> {
    return this.dictionaries.exercises();
  }

  @Post('exercises')
  createExercise(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodPipe(createExerciseRequestSchema)) body: CreateExerciseRequest,
  ): Promise<ExerciseDto> {
    return this.dictionaries.createExercise(actor, body);
  }

  @Patch('exercises/:id')
  updateExercise(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(updateExerciseRequestSchema)) body: UpdateExerciseRequest,
  ): Promise<ExerciseDto> {
    return this.dictionaries.updateExercise(actor, id, body);
  }

  @Get('plan-items')
  planItems(): Promise<PlanItemDto[]> {
    return this.dictionaries.planItems();
  }

  @Post('plan-items')
  createPlanItem(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodPipe(createPlanItemRequestSchema)) body: CreatePlanItemRequest,
  ): Promise<PlanItemDto> {
    return this.dictionaries.createPlanItem(actor, body);
  }

  @Patch('plan-items/:id')
  updatePlanItem(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(updatePlanItemRequestSchema)) body: UpdatePlanItemRequest,
  ): Promise<PlanItemDto> {
    return this.dictionaries.updatePlanItem(actor, id, body);
  }

  // ----- Settings -----

  @Get('settings')
  getSettings(): Promise<ClubSettings> {
    return this.settings.get();
  }

  @Put('settings')
  async updateSettings(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodPipe(clubSettingsSchema)) body: ClubSettings,
  ): Promise<ClubSettings> {
    const saved = await this.settings.update(body);
    await this.audit.log({
      actorId: actor.id,
      action: 'SETTINGS_UPDATED',
      entity: 'Setting',
      payload: { ...body },
    });
    return saved;
  }
}
