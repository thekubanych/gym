import { expect, test } from '@playwright/test';
import { cellName, clubDate, dayHeader, signIn, USERS, useRussian, weekStart } from './helpers';

test.beforeEach(async ({ context }) => {
  await useRussian(context);
});

test('member fills today in the weekly table: points and status change at once', async ({
  page,
}) => {
  await signIn(page, USERS.memberEmpty);
  await expect(page).toHaveURL(/\/today$/);
  await expect(dayHeader(page).getByText('Не заполнен')).toBeVisible();

  const chips = page.getByRole('button', { name: /^Минимум \d+: \d+$/ });
  await expect(chips).toHaveCount(13);
  for (let i = 0; i < 13; i++) await chips.first().click();

  await expect(dayHeader(page).getByText('минимум недели: 13 из 13')).toBeVisible();
  await expect(dayHeader(page).getByText('Минимум недели выполнен')).toBeVisible();
  await expect(dayHeader(page).getByText('979', { exact: true })).toBeVisible();
  await expect(page.getByText(/Сохранено в \d\d:\d\d/)).toBeVisible();

  // The server keeps it.
  await page.reload();
  await expect(dayHeader(page).getByText('минимум недели: 13 из 13')).toBeVisible();
  const day = await (await page.request.get(`/api/v1/daily/${clubDate()}`)).json();
  expect(day).toMatchObject({ totalPoints: 979, status: 'MIN_MET' });
});

test('typing into the cells of today and moving down with "Next"', async ({ page }) => {
  await signIn(page, USERS.memberEmpty);
  const first = page.getByRole('textbox', { name: 'К-К, сегодня' });
  await first.click();
  await page.keyboard.type('25');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'ЖВШ, сегодня' })).toBeFocused();
  await expect(first).toHaveValue('25');
});

test('member fills an earlier day of this week', async ({ page }) => {
  const yesterday = clubDate(1);
  test.skip(weekStart(yesterday) !== weekStart(clubDate()), 'Today is the first day of the week');
  await signIn(page, USERS.memberEmpty);
  const cell = page.getByRole('textbox', { name: cellName('КН', yesterday) });
  await cell.click();
  await page.keyboard.type('3');
  await cell.blur();
  await expect(page.getByText(/Сохранено в \d\d:\d\d/)).toBeVisible();
  const day = await (await page.request.get(`/api/v1/daily/${yesterday}`)).json();
  expect(day.rows.find((r: { code: string }) => r.code === 'КН').value).toBe(3);
});

test('past weeks are visible but closed to the member', async ({ page }) => {
  await signIn(page, USERS.memberEmpty);
  await page.goto('/history');
  await expect(page.getByRole('gridcell').first()).toBeVisible();
  await page.goto('/today');
  await page.getByRole('button', { name: 'Предыдущая неделя' }).click();
  await expect(page.getByText('Прошлые недели вносит капитан')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Готово' })).toHaveCount(0);
});

test('input without network reaches the server when it returns', async ({ page, context }) => {
  await signIn(page, USERS.memberShort);
  await expect(dayHeader(page).getByText('минимум недели: 12 из 13')).toBeVisible();

  await context.setOffline(true);
  const cell = page.getByRole('textbox', { name: 'СБК, сегодня' });
  await cell.click();
  await page.keyboard.type('1');
  await cell.blur();
  await expect(page.getByText('Нет связи — сохраним при подключении')).toBeVisible();
  await expect(dayHeader(page).getByText('минимум недели: 12 из 13')).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText(/Сохранено в \d\d:\d\d/)).toBeVisible({ timeout: 20_000 });
  const day = await (await page.request.get(`/api/v1/daily/${clubDate()}`)).json();
  expect(day.rows.find((r: { code: string }) => r.code === 'СБК').value).toBe(1);
});

test('member reads the plan of the own team only', async ({ page }) => {
  await signIn(page, USERS.memberEmpty);
  await page.goto('/plan');
  await expect(page.getByText('Только просмотр')).toBeVisible();
  const cell = page.getByRole('button', { name: /^СПТ, / }).first();
  await expect(cell).toBeDisabled();
});
