import { expect, test, type Page } from '@playwright/test';

const ZONE = 'Europe/Warsaw';
test.use({ timezoneId: ZONE });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'tz', value: ZONE, url: baseURL }]);
});

/**
 * Submits an entry whose request never reaches the server and closes the
 * dialog while it is still being sent. Answers what cuts the request, and
 * how many times the entry was sent.
 */
async function sendHeldEntry(
  page: Page
): Promise<{ cut: () => void; sends: () => number }> {
  let cut = () => {};
  let sends = 0;
  const held = new Promise<void>((resolve) => {
    cut = resolve;
  });
  await page.route('**/api/transactions', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    sends += 1;
    await held;
    await route.abort();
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
  return { cut, sends: () => sends };
}

/** The entry queues stored in the browser, once the entry's toast is up. */
async function storedQueues(page: Page): Promise<string[]> {
  // The toast, whichever it is, comes after the storage write.
  await expect(page.locator('[data-sonner-toast]')).toBeVisible();
  return page.evaluate(() =>
    Object.keys(localStorage).filter((key) =>
      key.startsWith('money-manager:entry-queue:')
    )
  );
}

test('an entry that gets no answer after its dialog closed is kept', async ({
  page,
}) => {
  const { cut } = await sendHeldEntry(page);
  cut();
  expect(await storedQueues(page)).toHaveLength(1);
});

test('an entry whose signal drops while it is sent is kept before the signal is back', async ({
  page,
  context,
}) => {
  const { cut, sends } = await sendHeldEntry(page);
  await context.setOffline(true);
  cut();
  expect(await storedQueues(page)).toHaveLength(1);
  expect(sends()).toBe(1);
});

// The sign-out is answered by the test, so the suite's own session stays.
// Its answer points at this page with a hash, which navigates without
// unloading: the moment between the clear and the unload, held open.
test('an entry still being sent is counted at sign-out and not kept after it', async ({
  page,
}) => {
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

  const { cut, sends } = await sendHeldEntry(page);
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/#out$/);
  expect(asked).toEqual([
    '1 change made without signal has not been sent yet. Sign out and drop it?',
  ]);

  cut();
  expect(await storedQueues(page)).toEqual([]);
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'You signed out before this entry was sent'
  );
  // A second send would go out under whoever signed in since.
  expect(sends()).toBe(1);
});
