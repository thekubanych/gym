import { type BrowserContext, expect, type Page } from '@playwright/test';

/** Test passwords of the e2e seed (packages/db/src/seed/e2e-cli.ts). */
export const DEMO_PASSWORD = 'Demo-pass-42';
export const ADMIN = { login: 'admin', password: 'Admin-pass-42' };

/**
 * Logins of the demo club. On the seeded day: the captain of team 1 met the minimum,
 * Mamytov is one exercise short, Kadyrov has nothing, Satarov had nothing yesterday.
 */
export const USERS = {
  captain: 'zhumabaev201',
  memberShort: 'mamytov301',
  memberEmpty: 'kadyrov302',
  memberSatarov: 'satarov305',
  coachA: 'bakirov101',
  headCoach: 'osmonov100',
} as const;

export function clubDate(daysAgo = 0): string {
  const now = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bishkek',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 4) % 7));
  return d.toISOString().slice(0, 10);
}

/** Accessible name of a cell of the weekly table in Russian: "К-К, чт, 8 октября". */
export function cellName(code: string, date: string): string {
  if (date === clubDate()) return `${code}, сегодня`;
  const label = new Intl.DateTimeFormat('ru', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
  return `${code}, ${label}`;
}

export async function useRussian(context: BrowserContext): Promise<void> {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'ru', domain: 'localhost', path: '/' }]);
}

export async function signIn(page: Page, login: string, password: string = DEMO_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Логин').fill(login);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** The header of the day form (not the app header). */
export function dayHeader(page: Page) {
  return page.getByRole('main').locator('header').first();
}
