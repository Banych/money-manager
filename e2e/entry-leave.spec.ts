import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

/** Only accounts a run of this file made carry a name of this shape. */
const RUN_NAME = /^e2e leave \d+$/;

async function entryIds(
  request: APIRequestContext,
  accountId: string
): Promise<string[]> {
  const response = await request.get(
    `/api/accounts/${accountId}/transactions?limit=50`
  );
  expect(response.status()).toBe(200);
  const { data } = await response.json();
  return data.map((entry: { id: string }) => entry.id);
}

test.afterEach(async ({ page, request }) => {
  // No page left to send a waiting entry while its account is deleted.
  await page.close();
  const response = await request.get('/api/accounts');
  expect(response.status()).toBe(200);
  const accounts = (await response.json()).filter((account: { name: string }) =>
    RUN_NAME.test(account.name)
  );
  for (const account of accounts) {
    for (const id of await entryIds(request, account.id)) {
      const gone = await request.delete(`/api/transactions/${id}`);
      expect(gone.ok()).toBe(true);
    }
    const gone = await request.delete(`/api/accounts/${account.id}?entries=0`);
    expect(gone.status()).toBe(204);
  }
});

const waiting = (page: Page) =>
  page.evaluate(
    () =>
      Object.keys(localStorage).filter((key) =>
        key.startsWith('money-manager:entry-queue:')
      ).length
  );

// The open tab's own link loads the page in full, which cuts a send short.
for (const arrives of [false, true]) {
  test(`an entry still being sent when a menu tap loads the page is saved once (the send ${
    arrives ? 'arrives' : 'is lost'
  })`, async ({ page, request }) => {
    const name = `e2e leave ${Date.now()}`;
    const created = await request.post('/api/accounts', {
      data: { name, balance: 0, currency: 'EUR', type: 'BANK_ACCOUNT' },
    });
    expect(created.status()).toBe(201);
    const { id: accountId } = await created.json();

    const ids: string[] = [];
    let reached = () => {};
    const firstHeld = new Promise<void>((resolve) => {
      reached = resolve;
    });
    await page.route('**/api/transactions', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      ids.push(route.request().postDataJSON().clientId);
      if (ids.length > 1) return route.continue();
      // The first send never gets an answer.
      if (arrives) expect((await route.fetch()).ok()).toBe(true);
      reached();
    });

    await page.goto('/dashboard');
    // A tap before the page is hydrated loads the full page, not the dialog.
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: 'Add transaction' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Amount').fill('1.23');
    await form.getByRole('combobox', { name: 'Account' }).click();
    await page.getByRole('option', { name }).click();
    await form.locator('button[type="submit"]').click();
    await firstHeld;
    // Nothing shows as waiting while a send goes its normal way.
    expect(await waiting(page)).toBe(0);
    await form.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(form).toBeHidden();

    const loaded = page.waitForEvent('load');
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await loaded;

    // The new page sends the kept entry again, under the same id.
    await expect.poll(() => ids.length, { timeout: 20_000 }).toBe(2);
    expect(ids[1]).toBe(ids[0]);
    await expect.poll(() => waiting(page), { timeout: 20_000 }).toBe(0);
    expect(await entryIds(request, accountId)).toHaveLength(1);
  });
}
