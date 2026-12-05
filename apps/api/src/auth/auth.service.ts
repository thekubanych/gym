import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  type LoginRequest,
  type MeResponse,
  REFRESH_TOKEN_TTL_DAYS,
  todayInTimeZone,
} from '@club/shared';
import { ApiError } from '../common/api-error';
import { ClockService } from '../common/clock.service';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { type AccessTokenPayload, type AuthContext, type AuthUser } from './auth.types';
import { LoginThrottleService } from './login-throttle.service';
import { verifyPassword } from './passwords';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface IssuedTokens {
  access: string;
  refresh: string;
}

const userSelect = {
  id: true,
  firstName: true,
  lastName: true,
  login: true,
  role: true,
  tracksDaily: true,
  teamId: true,
  isActive: true,
} as const;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toAuthUser(u: {
  id: string;
  firstName: string;
  lastName: string;
  login: string;
  role: AuthUser['role'];
  tracksDaily: boolean;
  teamId: string | null;
}): AuthUser {
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    login: u.login,
    role: u.role,
    tracksDaily: u.tracksDaily,
    teamId: u.teamId,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly clock: ClockService,
    private readonly throttle: LoginThrottleService,
    private readonly settings: SettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async login(input: LoginRequest, ip: string): Promise<{ user: AuthUser; tokens: IssuedTokens }> {
    const now = this.clock.now();
    const key = this.throttle.key(input.login, ip);
    const lockedFor = await this.throttle.lockedFor(key, now);
    if (lockedFor > 0) throw this.lockedError(lockedFor);

    const user = await this.prisma.user.findUnique({
      where: { login: input.login },
      select: { ...userSelect, passwordHash: true },
    });
    const ok = await verifyPassword(user?.isActive ? user.passwordHash : null, input.password);
    if (!user || !user.isActive || !ok) {
      const lock = await this.throttle.fail(key, now);
      if (lock > 0) throw this.lockedError(lock);
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'Wrong login or password');
    }

    await this.throttle.reset(key);
    const tokens = await this.createSession(user.id, now);
    return { user: toAuthUser(user), tokens };
  }

  /** Rotates the refresh token: the old one stops working. */
  async refresh(refreshToken: string | undefined): Promise<IssuedTokens> {
    const now = this.clock.now();
    if (!refreshToken) throw this.unauthenticated();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { isActive: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt <= now || !session.user.isActive) {
      throw this.unauthenticated();
    }
    const refresh = randomBytes(32).toString('base64url');
    // The token hash must still match, so two parallel refreshes cannot both win.
    const updated = await this.prisma.session.updateMany({
      where: { id: session.id, tokenHash: session.tokenHash, revokedAt: null },
      data: {
        tokenHash: hashToken(refresh),
        expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * DAY_MS),
        lastUsedAt: now,
      },
    });
    if (updated.count !== 1) throw this.unauthenticated();
    return { access: await this.signAccess(session.userId, session.id), refresh };
  }

  async logout(refreshToken: string | undefined, sessionId: string | undefined): Promise<void> {
    const now = this.clock.now();
    if (refreshToken) {
      await this.prisma.session.updateMany({
        where: { tokenHash: hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: now },
      });
    }
    if (sessionId) {
      await this.prisma.session.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: now },
      });
    }
  }

  /** Closes every session of the user (password reset, deactivation). */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
  }

  /** Resolves the access token of a request into the signed-in user. */
  async authenticate(accessToken: string | undefined): Promise<AuthContext | null> {
    if (!accessToken) return null;
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(accessToken, {
        algorithms: ['HS256'],
        clockTimestamp: Math.floor(this.clock.now().getTime() / 1000),
      });
    } catch {
      return null;
    }
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      select: { userId: true, revokedAt: true, expiresAt: true, user: { select: userSelect } },
    });
    const now = this.clock.now();
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt <= now ||
      !session.user.isActive
    ) {
      return null;
    }
    return { user: toAuthUser(session.user), sessionId: payload.sid };
  }

  async me(user: AuthUser): Promise<MeResponse> {
    const settings = await this.settings.get();
    const team = user.teamId
      ? await this.prisma.team.findUnique({ where: { id: user.teamId }, select: { name: true } })
      : null;
    const now = this.clock.now();
    return {
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        login: user.login,
        role: user.role,
        tracksDaily: user.tracksDaily,
        teamId: user.teamId,
        teamName: team?.name ?? null,
      },
      club: {
        name: settings.clubName,
        timeZone: settings.timeZone,
        today: todayInTimeZone(settings.timeZone, now),
        serverTime: now.toISOString(),
        editDepthWeeks: settings.editDepthWeeks,
        reminderFirstTime: settings.reminderFirstTime,
      },
      push: { publicKey: this.env.VAPID_PUBLIC_KEY || null },
      unreadNotices: await this.prisma.noticeRecipient.count({
        where: { userId: user.id, readAt: null },
      }),
    };
  }

  private async createSession(userId: string, now: Date): Promise<IssuedTokens> {
    const refresh = randomBytes(32).toString('base64url');
    const session = await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(refresh),
        expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * DAY_MS),
      },
    });
    return { access: await this.signAccess(userId, session.id), refresh };
  }

  private signAccess(userId: string, sessionId: string): Promise<string> {
    // `iat` from the club clock, so expiry follows the same time source as sessions.
    const iat = Math.floor(this.clock.now().getTime() / 1000);
    const payload: AccessTokenPayload & { iat: number } = { sub: userId, sid: sessionId, iat };
    return this.jwt.signAsync(payload, {
      algorithm: 'HS256',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
  }

  private lockedError(seconds: number): ApiError {
    return new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'LOGIN_LOCKED', 'Sign-in paused', {
      retryAfter: seconds,
    });
  }

  private unauthenticated(): ApiError {
    return new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Session expired');
  }
}
