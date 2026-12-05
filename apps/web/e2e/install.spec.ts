import { devices, expect, type Page, test } from '@playwright/test';
import { signIn, USERS, useRussian } from './helpers';

test.beforeEach(async ({ context }) => {
  await useRussian(context);
});

const HINT = 'Установите портал как приложение';

/** What a Chromium browser sends once the portal can be installed. */
async function offerInstall(page: Page, outcome: 'accepted' | 'dismissed') {
  await page.evaluate((answer) => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: () => {
        const w = window as unknown as { prompted?: number };
        w.prompted = (w.prompted ?? 0) + 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: answer }),
    });
    window.dispatchEvent(event);
  }, outcome);
}

function prompted(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { prompted?: number }).prompted ?? 0);
}

test('the install hint installs the portal with one tap', async ({ page }) => {
  await signIn(page, USERS.memberEmpty);
  await expect(page).toHaveURL(/\/today$/);
  await offerInstall(page, 'accepted');
  const hint = page.getByRole('region', { name: HINT });
  await hint.getByRole('button', { name: 'Установить', exact: true }).click();
  expect(await prompted(page)).toBe(1);
  await expect(hint).toHaveCount(0);
});

test('the hint can be hidden for good; the profile keeps the install button', async ({ page }) => {
  await signIn(page, USERS.coachA);
  await expect(page).toHaveURL(/\/overview$/);
  await offerInstall(page, 'dismissed');
  const hint = page.getByRole('region', { name: HINT });
  await expect(hint).toBeVisible();
  await hint.getByRole('button', { name: 'Скрыть' }).click();
  await expect(hint).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Команда 1' })).toBeVisible();
  await offerInstall(page, 'dismissed');
  await expect(hint).toHaveCount(0);

  await page.goto('/profile');
  await offerInstall(page, 'dismissed');
  await page.getByRole('main').getByRole('button', { name: 'Установить приложение' }).click();
  expect(await prompted(page)).toBe(1);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: devices['iPhone 14'].userAgent });

  test('a coach gets the two steps; a member gets them from the reminders card', async ({
    page,
  }) => {
    await signIn(page, USERS.coachA);
    const hint = page.getByRole('region', { name: HINT });
    await expect(hint.getByText('Выберите «На экран Домой»')).toBeVisible();
    await expect(hint.getByRole('button', { name: 'Установить', exact: true })).toHaveCount(0);

    await page.goto('/profile');
    await page.getByRole('main').getByRole('button', { name: 'Установить приложение' }).click();
    await expect(page.getByRole('dialog', { name: 'Установка на iPhone' })).toBeVisible();
  });

  test('a member sees no second hint on "Today"', async ({ page }) => {
    await signIn(page, USERS.memberEmpty);
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('textbox').first()).toBeVisible();
    await expect(page.getByRole('region', { name: HINT })).toHaveCount(0);
  });
});
