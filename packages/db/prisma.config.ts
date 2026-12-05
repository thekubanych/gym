import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

// One .env at the monorepo root serves every package.
const envFiles = [resolve(__dirname, '.env'), resolve(__dirname, '../../.env')].filter((p) =>
  existsSync(p),
);
if (envFiles.length > 0) config({ path: envFiles, quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // `prisma generate` needs no database, so an empty URL is fine there.
    url: process.env.DATABASE_URL ?? '',
  },
});
