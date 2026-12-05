import { stat } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { ADMIN, clubDate, signIn, USERS, useRussian, weekStart } from './helpers';

test.beforeEach(async ({ context }) => {
  await useRussian(context);
});

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Presses "Download" in the open report dialog and returns the saved file. */
async function saveReport(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Скачать' }).click(),
  ]);
  const file = await download.path();
  expect((await stat(file)).size).toBeGreaterThan(5000);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  return download.suggestedFilename();
}

test('captain downloads the weekly report of the own team', async ({ page }) => {
  await signIn(page, USERS.captain);
  await page.goto('/team');
  await page.getByRole('button', { name: 'Отчёт Excel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Отчёт Excel' });
  await expect(dialog.getByText('В отчёте — ваша команда.')).toBeVisible();
  // The current week is the latest one there is.
  await expect(dialog.getByRole('button', { name: 'Следующий период' })).toBeDisabled();

  const monday = weekStart(clubDate());
  expect(await saveReport(page)).toBe(`club-report-${monday}_${addDays(monday, 6)}.xlsx`);
});

test('head coach downloads the report of the previous month', async ({ page }) => {
  await signIn(page, USERS.headCoach);
  await expect(page).toHaveURL(/\/overview$/);
  await page.getByRole('button', { name: 'Отчёт Excel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Отчёт Excel' });
  await expect(dialog.getByText('В отчёте — весь клуб.')).toBeVisible();
  await dialog.getByText('Месяц', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Предыдущий период' }).click();
  await expect(dialog.getByRole('button', { name: 'Следующий период' })).toBeEnabled();

  const previousMonth = addDays(`${clubDate().slice(0, 7)}-01`, -1).slice(0, 7);
  expect(await saveReport(page)).toBe(`club-report-${previousMonth}.xlsx`);
});

test('administrator downloads the monthly report of the club', async ({ page }) => {
  await signIn(page, ADMIN.login, ADMIN.password);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole('button', { name: 'Отчёт Excel' }).click();
  await page.getByRole('dialog').getByText('Месяц', { exact: true }).click();
  expect(await saveReport(page)).toBe(`club-report-${clubDate().slice(0, 7)}.xlsx`);
});

test('a member has no report', async ({ page }) => {
  await signIn(page, USERS.memberEmpty);
  await page.goto('/plan');
  await expect(page.getByRole('button', { name: 'Отчёт Excel' })).toHaveCount(0);
  expect((await page.request.get('/api/v1/reports/export?period=week')).status()).toBe(403);
});
