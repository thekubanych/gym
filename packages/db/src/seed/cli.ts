/* eslint-disable no-console */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_SETTINGS, generatePassword, todayInTimeZone } from '@club/shared';
import { config } from 'dotenv';
import { createPrismaClient } from '../client';
import { seedDemo } from './demo';
import { seedAdmin, seedDictionaries, seedSettings } from './seed';

const envFiles = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')].filter(
  (p) => existsSync(p),
);
if (envFiles.length > 0) config({ path: envFiles, quiet: true });

async function main() {
  const prisma = createPrismaClient(process.env.DATABASE_URL ?? '');
  try {
    await seedSettings(prisma);
    await seedDictionaries(prisma);
    console.log('Dictionaries and settings: ok');

    const login = process.env.SEED_ADMIN_LOGIN?.trim();
    const password = process.env.SEED_ADMIN_PASSWORD ?? '';
    if (!login) {
      console.warn('SEED_ADMIN_LOGIN is empty: the first administrator was not created');
    } else {
      const exists = await prisma.user.findUnique({ where: { login } });
      if (exists) {
        console.log(`Administrator "${login}": already exists`);
      } else if (password.length < 10) {
        throw new Error('SEED_ADMIN_PASSWORD must be at least 10 characters');
      } else {
        await seedAdmin(prisma, {
          login,
          password,
          firstName: process.env.SEED_ADMIN_FIRST_NAME?.trim() || 'Админ',
          lastName: process.env.SEED_ADMIN_LAST_NAME?.trim() || 'Клуба',
        });
        console.log(`Administrator "${login}": created`);
      }
    }

    if (process.argv.includes('--demo')) {
      if ((await prisma.team.count()) > 0) {
        console.log('Demo club: teams already exist, skipped');
        return;
      }
      const demoPassword = process.env.SEED_DEMO_PASSWORD || generatePassword();
      const setting = await prisma.setting.findUnique({ where: { key: 'timeZone' } });
      const timeZone =
        typeof setting?.value === 'string' ? setting.value : DEFAULT_SETTINGS.timeZone;
      const demo = await seedDemo(prisma, {
        today: todayInTimeZone(timeZone),
        password: demoPassword,
      });
      console.log(`Demo club created. Password of every demo user: ${demo.password}`);
      console.log(`  head coach: ${demo.headCoach.login}`);
      console.log(`  inspector:  ${demo.inspector.login}`);
      console.log(`  coaches:    ${demo.coaches.map((c) => c.login).join(', ')}`);
      for (const t of demo.teams) {
        console.log(
          `  ${t.name}: captain ${t.captain.login}; members ${t.members.map((m) => m.login).join(', ')}`,
        );
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
