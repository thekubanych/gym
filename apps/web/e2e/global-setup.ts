import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

/** A fresh demo club in the e2e database before the scenarios. */
export default function globalSetup(): void {
  const url =
    process.env.DATABASE_URL_E2E ?? 'postgresql://club:club@localhost:5433/club_portal_e2e';
  execSync('pnpm seed:e2e', {
    cwd: resolve(__dirname, '../../../packages/db'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
