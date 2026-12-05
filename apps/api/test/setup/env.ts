import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';

// Tests always run against the separate test database.
const root = resolve(__dirname, '../../../..');
const envFile = resolve(root, '.env');
if (existsSync(envFile)) config({ path: envFile, quiet: true });

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgresql://club:club@localhost:5433/club_portal_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-'.padEnd(48, 'x');
process.env.COOKIE_SECURE = 'false';
process.env.TRUST_PROXY = 'true';
process.env.REMINDERS_ENABLED = 'false';
