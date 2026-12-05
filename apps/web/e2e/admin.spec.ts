import { expect, test } from '@playwright/test';
import { ADMIN, clubDate, signIn, useRussian, weekStart } from './helpers';

test.beforeEach(async ({ context }) => {
  await useRussian(context);
});

test('administrator: the columns of today match the data', async ({ page }) => {
  await signIn(page, ADMIN.login, ADMIN.password);
  await expect(page).toHaveURL(/\/admin$/);
  const overview = await (await page.request.get('/api/v1/overview')).json();
  const columns: Array<[string, number]> = [
    ['Минимум недели выполнен', overview.counts.MIN_MET],
    ['Ниже минимума недели', overview.counts.BELOW_MIN],
    ['Не заполнен', overview.counts.NOT_FILLED],
  ];
  for (const [title, count] of columns) {
    const heading = page.getByRole('heading', { name: new RegExp(`^${title}`) });
    await expect(heading).toContainText(String(count));
  }
  expect(columns.reduce((sum, [, n]) => sum + n, 0)).toBe(16);
});

test('administrator creates a member who signs in with the issued data', async ({
  page,
  browser,
}) => {
  await signIn(page, ADMIN.login, ADMIN.password);
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Создать пользователя' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Фамилия').fill('Тестов');
  await dialog.getByLabel('Имя').fill('Нурбек');
  await dialog.getByLabel('Команда').selectOption({ label: 'Команда 3 · 3 из 5' });
  await dialog.getByRole('button', { name: 'Сохранить' }).click();

  const issued = page.getByRole('dialog', { name: 'Данные для входа' });
  await expect(issued).toBeVisible();
  const values = await issued.locator('dd').allTextContents();
  const [login, password] = values;
  expect(login).toMatch(/^testov\d{3}$/);
  expect(password).toHaveLength(10);

  const context = await browser.newContext();
  await useRussian(context);
  const member = await context.newPage();
  await signIn(member, login!, password!);
  await expect(member).toHaveURL(/\/today$/);
  await context.close();
});

test('administrator finds the plan in the menu and fills a day weeks ago', async ({ page }) => {
  await signIn(page, ADMIN.login, ADMIN.password);
  await page.getByRole('link', { name: 'План', exact: true }).first().click();
  await expect(page).toHaveURL(/\/plan/);
  const old = weekStart(clubDate(21));
  const teams = await (await page.request.get('/api/v1/plans/teams')).json();
  await page.goto(`/plan?week=${old}&team=${teams[0].id}`);
  await expect(page.getByText('Только просмотр')).toHaveCount(0);
  const cell = page.getByRole('button', { name: /^СПТ, / }).first();
  await cell.click();
  await expect
    .poll(async () => {
      const plan = await (
        await page.request.get(`/api/v1/plans/${old}?teamId=${teams[0].id}`)
      ).json();
      return plan.checks.length;
    })
    .toBeGreaterThan(0);
});
