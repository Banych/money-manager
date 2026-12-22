import { expect, test } from '@playwright/test';

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a protected page sends you to sign in', async ({ page }) => {
    await page.goto('/accounts');
    await expect(page).toHaveURL(/\/auth\/signin/);
  });

  test('the landing page has one way in and lists every feature', async ({
    page,
  }) => {
    await page.goto('/');
    // The top bar has its own Sign In once the session has loaded; wait for
    // it, so the count below is of a settled page, and leave it out.
    await expect(
      page.locator('[data-top-bar]').getByRole('link', { name: /sign in/i })
    ).toBeVisible();
    await expect(
      page.locator('a:not([data-top-bar] a)', { hasText: /sign in/i })
    ).toHaveCount(1);
    for (const feature of ['Shopping List', 'Recipes', 'Prices']) {
      await expect(page.getByText(feature, { exact: true })).toBeVisible();
    }
  });
});

test.describe('signed in', () => {
  for (const [path, title] of [
    ['/dashboard', 'Home'],
    ['/transactions', 'Spending'],
    ['/accounts', 'Accounts'],
    ['/reports', 'Report'],
    ['/shopping', 'Shopping list'],
    ['/shopping/recipes', 'Recipes'],
    ['/shopping/prices', 'Prices'],
  ]) {
    test(`${path} renders`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      // Each tab names its page, not only the app (issue 221).
      await expect(page).toHaveTitle(`${title} - Money Manager`);
      // The bottom bar shows only to a signed-in session.
      await expect(
        page.getByRole('link', { name: 'Shopping', exact: true })
      ).toBeVisible();
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    });
  }

  test('the profile menu button is named and thumb-sized', async ({ page }) => {
    await page.goto('/dashboard');
    const trigger = page.locator(
      '[data-top-bar] [data-slot="dropdown-menu-trigger"]'
    );
    await expect(trigger).toHaveAccessibleName(/^Account menu, \S/);
    const box = await trigger.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test('the profile menu has thumb-sized items on one line', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await page
      .locator('[data-top-bar] [data-slot="dropdown-menu-trigger"]')
      .click();
    const items = page.getByRole('menuitem');
    await expect(items).toHaveCount(4);
    // The menu opens with a zoom from 95%: measured mid-animation, a 44 px
    // item reads about 42 px (failed once in a full run, 2026-12-14).
    await page
      .getByRole('menu')
      .evaluate((menu) =>
        Promise.all(
          menu.getAnimations({ subtree: true }).map((a) => a.finished)
        ).then(() => undefined)
      );
    for (const item of await items.all()) {
      const box = await item.boundingBox();
      // 44 px on phones; a second line of text would make it 52 or more.
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeLessThan(50);
    }
  });
});
