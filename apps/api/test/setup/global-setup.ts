import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';

/** Applies migrations to the test database once before all API tests. */
export default function setup(): void {
  const root = resolve(__dirname, '../../../..');
  const envFile = resolve(root, '.env');
  if (existsSync(envFile)) config({ path: envFile, quiet: true });
  const url =
    process.env.DATABASE_URL_TEST ?? 'postgresql://club:club@localhost:5433/club_portal_test';
  execSync('pnpm exec prisma migrate deploy', {
    cwd: resolve(root, 'packages/db'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
