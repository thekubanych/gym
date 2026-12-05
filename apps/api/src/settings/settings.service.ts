import { Injectable } from '@nestjs/common';
import {
  addDays,
  CLUB_SETTING_KEYS,
  type ClubSettings,
  clubSettingsSchema,
  DEFAULT_SETTINGS,
  type IsoDate,
  todayInTimeZone,
  weekStartOf,
} from '@club/shared';
import { ClockService } from '../common/clock.service';
import { PrismaService } from '../prisma/prisma.service';

const CACHE_MS = 10_000;

@Injectable()
export class SettingsService {
  private cache: { value: ClubSettings; at: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async get(): Promise<ClubSettings> {
    const now = Date.now();
    if (this.cache && now - this.cache.at < CACHE_MS) return this.cache.value;
    const rows = await this.prisma.setting.findMany();
    const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      if ((CLUB_SETTING_KEYS as string[]).includes(row.key)) merged[row.key] = row.value;
    }
    const parsed = clubSettingsSchema.safeParse(merged);
    const value = parsed.success ? parsed.data : DEFAULT_SETTINGS;
    this.cache = { value, at: now };
    return value;
  }

  async update(next: ClubSettings): Promise<ClubSettings> {
    await this.prisma.$transaction(
      CLUB_SETTING_KEYS.map((key) =>
        this.prisma.setting.upsert({
          where: { key },
          create: { key, value: next[key] },
          update: { value: next[key] },
        }),
      ),
    );
    this.cache = null;
    return this.get();
  }

  /** Today in the club time zone. */
  async today(): Promise<IsoDate> {
    const { timeZone } = await this.get();
    return todayInTimeZone(timeZone, this.clock.now());
  }

  /** Earliest date a captain may still edit: Monday of the current week minus N weeks. */
  editFrom(today: IsoDate, settings: ClubSettings): IsoDate {
    return addDays(weekStartOf(today), -7 * settings.editDepthWeeks);
  }

  invalidate(): void {
    this.cache = null;
  }
}
