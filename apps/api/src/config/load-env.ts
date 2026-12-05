import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';

/** Loads `.env` from the app folder or the monorepo root (whichever exists). */
export function loadEnvFiles(): void {
  const candidates = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')];
  const path = candidates.filter((p) => existsSync(p));
  if (path.length > 0) config({ path, quiet: true });
}
