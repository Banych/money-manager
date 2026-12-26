import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

/** Only accounts a run of this file made carry a name of this shape. */
const RUN_NAME = /^e2e expense \d+$/;
const AMOUNT = 1.23;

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

async function runAccounts(request: APIRequestContext) {
  const response = await request.get('/api/accounts');
  expect(response.status()).toBe(200);
  const accounts: { id: string; name: string; balance: number }[] =
    await response.json();
  return accounts.filter((account) => RUN_NAME.test(account.name));
}

test.afterEach(async ({ request }) => {
  // Whatever this or an earlier failed run left: the entries, then the
  // account, whose balance is zero again without them.
  for (const account of await runAccounts(request)) {
    for (const id of await entryIds(request, account.id)) {
      const gone = await request.delete(`/api/transactions/${id}`);
      expect(gone.ok()).toBe(true);
    }
    const gone = await request.delete(`/api/accounts/${account.id}?entries=0`);
    expect(gone.status()).toBe(204);
  }
});

/**
 * The shopping page with two refused trips on the phone, alike in all but
 * their ids: the same shop, account, amount and time.
 */
async function openWithFailedTrips(page: Page, accountId: string) {
  await page.goto('/shopping');
  await page.evaluate(
    async ({ accountId, amount }) => {
      const session = await (await fetch('/api/auth/session')).json();
      const at = new Date(Date.now() - 60_000).toISOString();
      localStorage.setItem(
        `money-manager:shopping-queue:${session.user.id}`,
        JSON.stringify({
          changes: [],
          resolved: {},
          failed: [1, 2].map(() => ({
            id: crypto.randomUUID(),
            message: 'Account not found',
            at,
            shopName: 'e2e shop',
            payment: { accountId, amount, date: at },
          })),
        })
      );
    },
    { accountId, amount: AMOUNT }
  );
  await page.reload();
}

for (const hidden of ['an error', 'a reload'] as const) {
  test(`"Log as expense" tapped again after ${hidden} hid the save logs it once`, async ({
    page,
    request,
  }) => {
    const created = await request.post('/api/accounts', {
      data: {
        name: `e2e expense ${Date.now()}`,
        balance: 0,
        currency: 'EUR',
        type: 'BANK_ACCOUNT',
      },
    });
    expect(created.status()).toBe(201);
    const { id: accountId } = await created.json();

    let sends = 0;
    let saved = false;
    await page.route('**/api/transactions', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sends += 1;
      if (sends > 1) return route.continue();
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      saved = true;
      // After "a reload" nothing waits for the answer any more.
      if (hidden === 'a reload') return;
      await route.fulfill({
        status: 500,
        json: { error: 'Failed to create transaction' },
      });
    });

    await openWithFailedTrips(page, accountId);
    const cards = page.getByRole('alert').filter({ hasText: 'e2e shop' });
    const log = cards.getByRole('button', { name: 'Log as expense' });
    await expect(log).toHaveCount(2);

    await log.first().click();
    if (hidden === 'an error') {
      await expect(page.locator('[data-sonner-toast]')).toContainText(
        'Failed to create transaction'
      );
    }
    await expect.poll(() => saved).toBe(true);
    await page.reload();

    // The save was hidden, so the trip still asks to be logged.
    await expect(log).toHaveCount(2);
    await log.first().click();
    await expect(log).toHaveCount(1);
    expect(sends).toBe(2);
    expect(await entryIds(request, accountId)).toHaveLength(1);
    const account = (await runAccounts(request)).find(
      ({ id }) => id === accountId
    );
    expect(account?.balance).toBe(-AMOUNT);

    // The other trip is an expense of its own, however alike.
    await log.click();
    await expect(cards).toHaveCount(0);
    expect(await entryIds(request, accountId)).toHaveLength(2);
  });
}
