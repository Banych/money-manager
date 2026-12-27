import { expect, test, type Page, type Request } from '@playwright/test';

/** Only accounts a run of this file made carry a name of this shape. */
const RUN_NAME = /^e2e return \d+$/;

test.afterEach(async ({ request }) => {
  const response = await request.get('/api/accounts');
  expect(response.status()).toBe(200);
  const accounts: { id: string; name: string }[] = await response.json();
  for (const account of accounts.filter(({ name }) => RUN_NAME.test(name))) {
    const gone = await request.delete(`/api/accounts/${account.id}?entries=0`);
    expect(gone.status()).toBe(204);
  }
});

/** The app comes back into view, as after a switch to another app. */
const comeBack = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** The server render `router.refresh()` asks for, not a link's prefetch. */
const isRefresh = (request: Request) => {
  const headers = request.headers();
  return headers.rsc === '1' && !headers['next-router-prefetch'];
};

/** The "+" dialog over the page, with an amount typed in. */
async function typeInDialog(page: Page, path: string) {
  await page.goto(path);
  // A tap before the page is hydrated loads the full page, not the dialog.
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Add transaction' }).click();
  const amount = page
    .getByRole('dialog')
    .getByRole('textbox', { name: 'Amount' });
  await amount.fill('4.56');
  await page.waitForLoadState('networkidle');
  return amount;
}

test('coming back with no signal keeps the open form, and the page catches up', async ({
  page,
  request,
  context,
}) => {
  const amount = await typeInDialog(page, '/accounts');
  await context.setOffline(true);
  await comeBack(page);
  // Long enough for a refresh to have failed and loaded the page.
  await page.waitForTimeout(3_000);
  await expect(amount).toHaveValue('4.56');

  // Added by the partner meanwhile.
  const name = `e2e return ${Date.now()}`;
  const created = await request.post('/api/accounts', {
    data: { name, balance: 0, currency: 'EUR', type: 'BANK_ACCOUNT' },
  });
  expect(created.status()).toBe(201);
  // The page behind is hidden from roles by the dialog.
  const row = page.locator('a').filter({ hasText: name });
  await expect(row).toHaveCount(0);
  await context.setOffline(false);
  await expect(row).toHaveCount(1);
  await expect(amount).toHaveValue('4.56');

  // With a signal, coming back refreshes at once, as before.
  const refreshed = page.waitForRequest(isRefresh);
  await comeBack(page);
  await refreshed;
  await expect(amount).toHaveValue('4.56');
});

test('a new week with no signal keeps the form open over Spending', async ({
  page,
  context,
}) => {
  const amount = await typeInDialog(page, '/transactions');
  let refreshes = 0;
  page.on('request', (sent) => {
    if (isRefresh(sent)) refreshes += 1;
  });
  await context.setOffline(true);
  await page.clock.setFixedTime(Date.now() + 8 * 24 * 60 * 60 * 1000);
  await comeBack(page);
  // Long enough for a refresh to have failed and loaded the page.
  await page.waitForTimeout(3_000);
  await expect(amount).toHaveValue('4.56');
  expect(refreshes).toBe(0);

  await context.setOffline(false);
  await expect.poll(() => refreshes).toBe(1);
  await page.waitForLoadState('networkidle');
  await expect(amount).toHaveValue('4.56');
});
