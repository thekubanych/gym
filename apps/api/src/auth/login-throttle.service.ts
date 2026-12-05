import { Injectable } from '@nestjs/common';
import { LOGIN_LOCK_MINUTES, LOGIN_MAX_FAILURES } from '@club/shared';
import { PrismaService } from '../prisma/prisma.service';

const LOCK_MS = LOGIN_LOCK_MINUTES * 60 * 1000;

/** 5 failed sign-ins for a login + IP pair pause sign-in for 15 minutes. */
@Injectable()
export class LoginThrottleService {
  constructor(private readonly prisma: PrismaService) {}

  key(login: string, ip: string): string {
    return `${login.toLowerCase()}|${ip}`.slice(0, 120);
  }

  /** Seconds until the pair may try again, or 0 when it is not locked. */
  async lockedFor(key: string, now: Date): Promise<number> {
    const row = await this.prisma.loginThrottle.findUnique({ where: { key } });
    if (!row?.lockedUntil || row.lockedUntil <= now) return 0;
    return Math.ceil((row.lockedUntil.getTime() - now.getTime()) / 1000);
  }

  /** Records a failure; returns the lock in seconds when this failure triggers it. */
  async fail(key: string, now: Date): Promise<number> {
    const row = await this.prisma.loginThrottle.findUnique({ where: { key } });
    // Old failures (from before the last lock window) do not count.
    const stale = !row || now.getTime() - row.updatedAt.getTime() > LOCK_MS;
    const failures = (stale ? 0 : row.failures) + 1;
    if (failures >= LOGIN_MAX_FAILURES) {
      const lockedUntil = new Date(now.getTime() + LOCK_MS);
      await this.prisma.loginThrottle.upsert({
        where: { key },
        create: { key, failures: 0, lockedUntil },
        update: { failures: 0, lockedUntil },
      });
      return LOGIN_LOCK_MINUTES * 60;
    }
    await this.prisma.loginThrottle.upsert({
      where: { key },
      create: { key, failures, lockedUntil: null },
      update: { failures, lockedUntil: null },
    });
    return 0;
  }

  async reset(key: string): Promise<void> {
    await this.prisma.loginThrottle.deleteMany({ where: { key } });
  }
}
