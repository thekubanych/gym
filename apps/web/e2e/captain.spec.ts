import { expect, test } from '@playwright/test';
import { cellName, clubDate, signIn, USERS, useRussian, weekStart } from './helpers';

test.beforeEach(async ({ context }) => {
  await useRussian(context);
});

test('captain marks the plan of today in one tap', async ({ page }) => {
  await signIn(page, USERS.captain);
  const card = page.getByRole('region', { name: 'План на сегодня' });
  await expect(card.getByText('отмечено 0 из 8')).toBeVisible();
  await card.getByRole('button', { name: 'СПТ: Сделано' }).click();
  await card.getByRole('button', { name: 'ЭМТ: Не сделано' }).click();
  await expect(card.getByText('отмечено 2 из 8')).toBeVisible();

  // The marks are stored: done and not done are different states.
  const plan = await (await page.request.get(`/api/v1/plans/${weekStart(clubDate())}`)).json();
  const today = plan.checks.filter((c: { date: string }) => c.date === clubDate());
  expect(today).toHaveLength(2);
  expect(today.map((c: { done: boolean }) => c.done).sort()).toEqual([false, true]);
});

test('captain fills a missed day of a member; the member sees it marked', async ({
  page,
  browser,
}) => {
  const yesterday = clubDate(1);
  await signIn(page, USERS.captain);
  await page.goto('/team');
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Сатаров Эмир' })
    .getByRole('link', { name: 'Внести за участника' })
    .click();
  if (weekStart(yesterday) !== weekStart(clubDate())) {
    await page.getByRole('button', { name: 'Предыдущая неделя' }).click();
  }
  const cell = page.getByRole('textbox', { name: cellName('К-К', yesterday) });
  await cell.click();
  await page.keyboard.type('20');
  await cell.blur();
  await expect(page.getByText(/Сохранено в \d\d:\d\d/)).toBeVisible();

  const context = await browser.newContext();
  await useRussian(context);
  const member = await context.newPage();
  await signIn(member, USERS.memberSatarov);
  await member.goto(`/history/${yesterday}`);
  await expect(member).toHaveURL(new RegExp(`week=${weekStart(yesterday)}|/today$`));
  await expect(member.getByRole('img', { name: 'Внесено капитаном' })).toBeVisible();
  await context.close();
});

test('captain writes to the whole own team; a member reads it', async ({ page, browser }) => {
  await signIn(page, USERS.captain);
  await page.goto('/notices');
  await page.getByRole('button', { name: 'Написать' }).click();
  await expect(page.getByText('Всей команде')).toBeVisible();
  await expect(page.getByText('Капитанам')).toHaveCount(0);
  await page.getByLabel('Текст').fill('Завтра сбор в 7:00');
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByText('Отправлено 5 людям')).toBeVisible();

  const context = await browser.newContext();
  await useRussian(context);
  const member = await context.newPage();
  await signIn(member, USERS.memberShort);
  await member.goto('/notices');
  await expect(member.getByText('Завтра сбор в 7:00')).toBeVisible();
  await context.close();
});
