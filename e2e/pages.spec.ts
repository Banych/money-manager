import { expect, test } from '@playwright/test';

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a protected page sends you to sign in', async ({ page }) => {
    await page.goto('/accounts');
    await expect(page).toHaveURL(/\/auth\/signin/);
  });
});

test.describe('signed in', () => {
  for (const path of [
    '/dashboard',
    '/transactions',
    '/accounts',
    '/reports',
    '/shopping',
    '/shopping/recipes',
    '/shopping/prices',
  ]) {
    test(`${path} renders`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      // The bottom bar shows only to a signed-in session.
      await expect(
        page.getByRole('link', { name: 'Shopping', exact: true })
      ).toBeVisible();
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    });
  }
});
