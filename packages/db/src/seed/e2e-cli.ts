/* eslint-disable no-console */
/**
 * Prepares the database of the end-to-end tests: creates it if needed,
 * applies migrations, empties it and seeds the demo club with known test passwords.
 * Usage: DATABASE_URL=postgresql://…/club_portal_e2e tsx src/seed/e2e-cli.ts
 */
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  computeWeekToDate,
  DEFAULT_SETTINGS,
  isoDateToUtcDate,
  todayInTimeZone,
  weekStartOf,
} from '@club/shared';
import { createPrismaClient } from '../client';
import { seedDemo } from './demo';
import { seedAdmin, seedDictionaries, seedSettings } from './seed';

export const E2E_ADMIN = { login: 'admin', password: 'Admin-pass-42' };
export const E2E_DEMO_PASSWORD = 'Demo-pass-42';

const TABLES = [
  'AuditLog',
  'NoticeRecipient',
  'Notice',
  'CleanlinessScore',
  'CleanlinessCheck',
  'CleanlinessCategory',
  'JobRun',
  'LoginThrottle',
  'PushSubscription',
  'Session',
  'PlanCheck',
  'PlanValue',
  'WeeklyPlan',
  'DailyEntry',
  'DailyLog',
  'PlanItem',
  'Exercise',
  'Setting',
  'Team',
  'User',
];

async function ensureDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error(`Unexpected database name: ${name}`);
  const maintenance = new URL(url);
  maintenance.pathname = '/postgres';
  const prisma = createPrismaClient(maintenance.toString());
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT 1 AS n FROM pg_database WHERE datname = '${name}'`,
    );
    if (rows.length === 0) await prisma.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url || !url.includes('e2e')) {
    throw new Error('DATABASE_URL must point to an e2e database (its name contains "e2e")');
  }
  await ensureDatabase(url);
  execSync('pnpm exec prisma migrate deploy', {
    cwd: resolve(__dirname, '../..'),
    env: process.env,
    stdio: 'pipe',
  });

  const prisma = createPrismaClient(url);
  try {
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    await seedSettings(prisma);
    await seedDictionaries(prisma);
    await seedAdmin(prisma, { ...E2E_ADMIN, firstName: 'Админ', lastName: 'Клуба' });
    const today = todayInTimeZone(DEFAULT_SETTINGS.timeZone);
    const demo = await seedDemo(prisma, { today, password: E2E_DEMO_PASSWORD });
    await cleanWeekBeforeToday(prisma, ['mamytov301', 'kadyrov302'], today);
    console.log(JSON.stringify({ expectedToday: demo.expectedToday }));
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * The minimum is weekly, so what the diary shows today depends on the earlier days of the week,
 * i.e. on the weekday the tests run. The scenarios of these members start with today alone.
 */
async function cleanWeekBeforeToday(
  prisma: ReturnType<typeof createPrismaClient>,
  logins: string[],
  today: string,
): Promise<void> {
  const users = await prisma.user.findMany({ where: { login: { in: logins } } });
  const exercises = await prisma.exercise.findMany({ where: { isActive: true } });
  for (const user of users) {
    const where = {
      userId: user.id,
      date: { gte: isoDateToUtcDate(weekStartOf(today)), lt: isoDateToUtcDate(today) },
    };
    await prisma.dailyEntry.deleteMany({ where: { dailyLog: where } });
    await prisma.dailyLog.deleteMany({ where });
    const own = await prisma.dailyLog.findUnique({
      where: { userId_date: { userId: user.id, date: isoDateToUtcDate(today) } },
      include: { entries: true },
    });
    if (!own) continue;
    const values = Object.fromEntries(own.entries.map((e) => [e.exerciseId, e.value]));
    const { status } = computeWeekToDate(
      exercises.map((e) => ({ ...e, fullValue: e.fullValue ?? null })),
      [values],
    );
    await prisma.dailyLog.update({ where: { id: own.id }, data: { status } });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
