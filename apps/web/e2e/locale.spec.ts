import { expect, test } from '@playwright/test';
import { DEMO_PASSWORD, USERS } from './helpers';

test('the interface is Kyrgyz by default', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Кирүү' })).toBeVisible();
  await expect(page.getByText('Кирүүгө уруксатты клубдун администратору берет')).toBeVisible();
  await page.getByLabel('Логин').fill(USERS.memberEmpty);
  await page.getByLabel('Сырсөз', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Кирүү' }).click();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Бүгүн' })).toBeVisible();
});

test('a closed page leads to the sign-in screen', async ({ page }) => {
  await page.goto('/team');
  await expect(page).toHaveURL(/\/login$/);
  const robots = await page.request.get('/robots.txt');
  expect(await robots.text()).toContain('Disallow: /');
});
