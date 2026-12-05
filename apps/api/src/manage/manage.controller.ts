import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  type AdminUserDto,
  type CreateUserResponse,
  type IssuedCredentials,
  type ManageAssignRequest,
  manageAssignRequestSchema,
  type ManageCreateUserRequest,
  manageCreateUserRequestSchema,
  type ResetPasswordRequest,
  resetPasswordRequestSchema,
} from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { IdPipe, ZodPipe } from '../common/zod.pipe';
import { ManageService } from './manage.service';

/** People management of a coach (own branch) and of the head coach (whole club). */
@Controller('manage')
@Roles('COACH', 'HEAD_COACH')
export class ManageController {
  constructor(private readonly manage: ManageService) {}

  @Get('users')
  list(@CurrentUser() actor: AuthUser): Promise<AdminUserDto[]> {
    return this.manage.list(actor);
  }

  @Post('users')
  create(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodPipe(manageCreateUserRequestSchema)) body: ManageCreateUserRequest,
  ): Promise<CreateUserResponse> {
    return this.manage.create(actor, body);
  }

  @Post('users/:id/reset-password')
  @HttpCode(200)
  resetPassword(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(resetPasswordRequestSchema)) body: ResetPasswordRequest,
  ): Promise<IssuedCredentials> {
    return this.manage.resetPassword(actor, id, body.password);
  }

  @Post('users/:id/assign')
  @HttpCode(200)
  assign(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(manageAssignRequestSchema)) body: ManageAssignRequest,
  ): Promise<AdminUserDto> {
    return this.manage.assign(actor, id, body);
  }

  @Delete('users/:id')
  async remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', IdPipe) id: string,
  ): Promise<{ ok: true }> {
    await this.manage.remove(actor, id);
    return { ok: true };
  }
}
