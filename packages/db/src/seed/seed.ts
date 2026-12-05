import { CLUB_SETTING_KEYS, DEFAULT_SETTINGS, PASSWORD_HASH_PARAMS } from '@club/shared';
import argon2 from 'argon2';
import { type PrismaClient } from '../generated/prisma/client';
import { EXERCISE_SEED, PLAN_ITEM_SEED } from './data';

/** Creates missing dictionary rows; never overwrites what the admin has changed. */
export async function seedDictionaries(prisma: PrismaClient): Promise<void> {
  await prisma.exercise.createMany({
    data: EXERCISE_SEED.map((e, i) => ({
      code: e.code,
      label: e.code,
      minValue: e.minValue,
      pointsPerUnit: e.pointsPerUnit,
      sortOrder: (i + 1) * 10,
    })),
    skipDuplicates: true,
  });
  await prisma.planItem.createMany({
    data: PLAN_ITEM_SEED.map((p, i) => ({
      code: p.code,
      label: p.code,
      block: p.block,
      sortOrder: (i + 1) * 10,
    })),
    skipDuplicates: true,
  });
}

/** Creates missing settings with their defaults. */
export async function seedSettings(prisma: PrismaClient): Promise<void> {
  await prisma.setting.createMany({
    data: CLUB_SETTING_KEYS.map((key) => ({ key, value: DEFAULT_SETTINGS[key] })),
    skipDuplicates: true,
  });
}

export interface SeedAdminInput {
  login: string;
  password: string;
  firstName: string;
  lastName: string;
}

/** Creates the first administrator unless a user with this login already exists. */
export async function seedAdmin(
  prisma: PrismaClient,
  input: SeedAdminInput,
): Promise<'created' | 'exists'> {
  const existing = await prisma.user.findUnique({ where: { login: input.login } });
  if (existing) return 'exists';
  await prisma.user.create({
    data: {
      login: input.login,
      passwordHash: await argon2.hash(input.password, {
        type: argon2.argon2id,
        ...PASSWORD_HASH_PARAMS,
      }),
      firstName: input.firstName,
      lastName: input.lastName,
      role: 'ADMIN',
      tracksDaily: false,
    },
  });
  return 'created';
}
