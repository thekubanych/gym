import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  AUTH_COOKIES,
  type ClubPublicInfo,
  type LoginRequest,
  loginRequestSchema,
  type MeResponse,
} from '@club/shared';
import { type Request, type Response } from 'express';
import { ZodPipe } from '../common/zod.pipe';
import { ENV, type Env } from '../config/env';
import { SettingsService } from '../settings/settings.service';
import { AuthService } from './auth.service';
import { type AuthUser } from './auth.types';
import { clearAuthCookies, setAuthCookies } from './cookies';
import { CurrentUser, Public } from './decorators';

function cookie(req: Request, name: string): string | undefined {
  return (req.cookies as Record<string, string> | undefined)?.[name];
}

@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly settings: SettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(loginRequestSchema)) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponse> {
    const { user, tokens } = await this.auth.login(body, req.ip ?? 'unknown');
    setAuthCookies(res, tokens, this.env.COOKIE_SECURE);
    return this.auth.me(user);
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    try {
      const tokens = await this.auth.refresh(cookie(req, AUTH_COOKIES.refresh));
      setAuthCookies(res, tokens, this.env.COOKIE_SECURE);
      return { ok: true };
    } catch (err) {
      clearAuthCookies(res, this.env.COOKIE_SECURE);
      throw err;
    }
  }

  @Public()
  @Post('auth/logout')
  @HttpCode(200)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const current = await this.auth.authenticate(cookie(req, AUTH_COOKIES.access));
    await this.auth.logout(cookie(req, AUTH_COOKIES.refresh), current?.sessionId);
    clearAuthCookies(res, this.env.COOKIE_SECURE);
    return { ok: true };
  }

  @Public()
  @Get('auth/club')
  async club(): Promise<ClubPublicInfo> {
    const settings = await this.settings.get();
    return { name: settings.clubName };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser): Promise<MeResponse> {
    return this.auth.me(user);
  }
}
