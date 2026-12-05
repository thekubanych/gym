import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end scenarios of the five roles against the built API and web
 * (run `pnpm test:e2e` from the repository root: it builds first).
 * Their own database and ports, so the development servers may keep running.
 */
const E2E_DB =
  process.env.DATABASE_URL_E2E ?? 'postgresql://club:club@localhost:5433/club_portal_e2e';
const API_PORT = Number(process.env.E2E_API_PORT ?? 4180);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3180);
// The installed Google Chrome; set PW_CHANNEL=chromium after `playwright install chromium`.
const channel = process.env.PW_CHANNEL ?? 'chrome';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel,
    timezoneId: 'Asia/Bishkek',
    locale: 'ru-RU',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: { ...devices['Pixel 7'], channel },
      testIgnore: /admin\.spec\.ts/,
    },
    {
      name: 'desktop',
      use: { viewport: { width: 1440, height: 900 }, channel },
      testMatch: /admin\.spec\.ts/,
    },
  ],
  webServer: [
    {
      command: 'node ../api/dist/main.js',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'production',
        API_PORT: String(API_PORT),
        DATABASE_URL: E2E_DB,
        JWT_ACCESS_SECRET: 'e2e-secret-'.padEnd(48, 'x'),
        COOKIE_SECURE: 'false',
        TRUST_PROXY: 'true',
        REMINDERS_ENABLED: 'false',
      },
    },
    {
      command: `pnpm exec next start --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { API_INTERNAL_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
