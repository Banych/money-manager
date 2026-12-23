import { expect, test } from '@playwright/test';

const ZONE = 'Europe/Warsaw';
test.use({ timezoneId: ZONE });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'tz', value: ZONE, url: baseURL }]);
});

// Nothing here reaches the server: the entry's request is held and then
// cut, and the sign-out is answered by the test, so the suite's own session
// stays. Its answer points at this page with a hash, which navigates without
// unloading: the moment between the clear and the unload, held open.
test('an entry still being sent is counted at sign-out and not kept after it', async ({
  page,
}) => {
  let cut = () => {};
  const held = new Promise<void>((resolve) => {
    cut = resolve;
  });
  await page.route('**/api/transactions', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await held;
    await route.abort();
  });
  await page.route('**/api/auth/signout', (route) =>
    route.fulfill({
      json: { url: `${new URL(page.url()).origin}/dashboard#out` },
    })
  );
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void dialog.accept();
  });

  await page.goto('/dashboard');
  // A tap before the page is hydrated loads the full page, not the dialog.
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Add transaction' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Amount').fill('1.23');
  // A fresh browser remembers no account.
  await form.getByRole('combobox', { name: 'Account' }).click();
  await page.getByRole('option').first().click();
  const sending = page.waitForRequest(
    (r) => r.url().endsWith('/api/transactions') && r.method() === 'POST'
  );
  await form.locator('button[type="submit"]').click();
  await sending;
  await form.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(form).toBeHidden();

  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/#out$/);
  expect
    .soft(asked)
    .toEqual([
      '1 change made without signal has not been sent yet. Sign out and drop it?',
    ]);

  cut();
  // The entry's toast, whichever it is, comes after the storage write.
  await expect(page.locator('[data-sonner-toast]')).toBeVisible();
  const kept = await page.evaluate(() =>
    Object.keys(localStorage).filter((key) =>
      key.startsWith('money-manager:entry-queue:')
    )
  );
  expect(kept).toEqual([]);
});
