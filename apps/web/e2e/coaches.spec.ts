import { expect, test } from '@playwright/test';
import { signIn, USERS, useRussian } from './helpers';

test.beforeEach(async ({ context }) => {
  await useRussian(context);
});

test('coach sees only the teams of own captains', async ({ page }) => {
  await signIn(page, USERS.coachA);
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole('heading', { name: 'Команда 1' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Команда 2' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Команда 3' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Показать участников' }).first().click();
  await expect(page.getByText('Жумабаев Эрлан').first()).toBeVisible();

  const teams = await (await page.request.get('/api/v1/plans/teams')).json();
  expect(teams.map((x: { name: string }) => x.name).sort()).toEqual(['Команда 1', 'Команда 2']);
});

test('head coach sees the whole club with the coach level', async ({ page }) => {
  await signIn(page, USERS.headCoach);
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole('heading', { name: 'Бакиров Нурлан' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Садыкова Динара' })).toBeVisible();
  for (const name of ['Команда 1', 'Команда 2', 'Команда 3']) {
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
});
