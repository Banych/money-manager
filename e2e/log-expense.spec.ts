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

interface ListItem {
  id: string;
  note: string | null;
  checkedAt: string | null;
  checkedById: string | null;
  kind: { name: string };
}

async function openList(request: APIRequestContext): Promise<ListItem[]> {
  const response = await request.get('/api/shopping/items');
  expect(response.status()).toBe(200);
  return response.json();
}

/** Only rows a run of this file added carry a note of this shape. */
const RUN_NOTE = /^e2e expense \d+$/;
/** The user's own ticks a trip takes along; undoing it unticks them. */
let ticked: string[] = [];

const setTick = (request: APIRequestContext, itemId: string) =>
  request.patch(`/api/shopping/items/${itemId}`, { data: { checked: true } });

/** Undoes the trips paid from a run's account; their items come back. */
async function undoRunTrips(request: APIRequestContext) {
  const pending = await request.get('/api/shopping/trips');
  expect(pending.status()).toBe(200);
  for (const { id } of (await pending.json()) as { id: string }[]) {
    const receipt = await request.get(`/api/shopping/trips/${id}`);
    expect(receipt.status()).toBe(200);
    const { payment } = await receipt.json();
    if (!payment || !RUN_NAME.test(payment.account.name)) continue;
    const undone = await request.delete(`/api/shopping/trips/${id}`);
    expect(undone.ok()).toBe(true);
  }
}

test.afterEach(async ({ request }) => {
  // Whatever this or an earlier failed run left: the trips, the list as it
  // was, the entries, then the account, whose balance is zero again
  // without them.
  await undoRunTrips(request);
  const refused: number[] = [];
  for (const id of ticked.splice(0)) {
    const response = await setTick(request, id);
    // Deleted or bought from another phone meanwhile: the rest still count.
    if (![200, 404, 409].includes(response.status())) {
      refused.push(response.status());
    }
  }
  expect(refused).toEqual([]);
  for (const item of await openList(request)) {
    if (!item.note || !RUN_NOTE.test(item.note)) continue;
    const gone = await request.delete(`/api/shopping/items/${item.id}`);
    expect(gone.status()).toBe(204);
  }
  for (const account of await runAccounts(request)) {
    for (const id of await entryIds(request, account.id)) {
      const gone = await request.delete(`/api/transactions/${id}`);
      expect(gone.ok()).toBe(true);
    }
    const gone = await request.delete(`/api/accounts/${account.id}?entries=0`);
    expect(gone.status()).toBe(204);
  }
});

async function addRunAccount(request: APIRequestContext) {
  const name = `e2e expense ${Date.now()}`;
  const created = await request.post('/api/accounts', {
    data: { name, balance: 0, currency: 'EUR', type: 'BANK_ACCOUNT' },
  });
  expect(created.status()).toBe(201);
  const { id }: { id: string } = await created.json();
  return { id, name };
}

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
    const { id: accountId } = await addRunAccount(request);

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

/**
 * Ticks an item of this run for the trip to take; answers the user's id and
 * a shop name for the dialog.
 */
async function tickRunItem(request: APIRequestContext, note: string) {
  const session = await (await request.get('/api/auth/session')).json();
  const list = await openList(request);
  ticked = list
    .filter((item) => item.checkedAt && item.checkedById === session.user.id)
    .map((item) => item.id);
  // A seed kind: a new one would stay in the database.
  const kinds = await (await request.get('/api/shopping/kinds?q=Rice')).json();
  test.skip(!kinds[0], 'no seed kinds: run yarn seed:nonprod');
  const added = await request.post('/api/shopping/items', {
    data: { kindId: kinds[0].id, note },
  });
  expect(added.status()).toBe(201);
  const ticking = await setTick(request, (await added.json()).id);
  expect(ticking.status()).toBe(200);
  // A shop that is there already, for the same reason.
  const shops = await (await request.get('/api/shopping/shops')).json();
  const shopName: string = shops[0]?.name ?? 'e2e shop';
  return { userId: session.user.id as string, shopName };
}

/** Opens the Finish trip dialog and fills it in. */
async function fillFinishTrip(page: Page, shopName: string, account: string) {
  await page.goto('/shopping');
  await page.getByRole('button', { name: /Finish trip/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Finish trip' });
  await dialog.getByRole('textbox', { name: 'Shop' }).fill(shopName);
  await dialog.getByRole('combobox', { name: 'Account' }).click();
  await page.getByRole('option', { name: new RegExp(`^${account} `) }).click();
  await dialog.getByRole('textbox', { name: /^Amount/ }).fill(String(AMOUNT));
  return dialog;
}

for (const saved of [true, false]) {
  test(`"Log as expense" on a trip given up on ${saved ? 'though it was saved adds nothing' : 'and not saved logs it once'}`, async ({
    page,
    request,
  }) => {
    const { id: accountId, name } = await addRunAccount(request);
    const { userId, shopName } = await tickRunItem(request, name);

    let signal = false;
    let answered = 0;
    await page.route('**/api/shopping/trips', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      if (!signal) return route.abort();
      if (saved) expect((await route.fetch()).status()).toBe(201);
      answered += 1;
      await route.fulfill({ status: 504, body: 'gateway timeout' });
    });

    const dialog = await fillFinishTrip(page, shopName, name);
    await dialog.getByRole('button', { name: 'Finish trip' }).click();
    await expect(
      page.getByText(`Trip at ${shopName}: waiting to send.`)
    ).toBeVisible();

    // Four server errors so far: the next one is the last send.
    await page.evaluate((userId) => {
      const key = `money-manager:shopping-queue:${userId}`;
      const queue = JSON.parse(localStorage.getItem(key)!);
      queue.changes[0].serverErrors = 4;
      localStorage.setItem(key, JSON.stringify(queue));
    }, userId);
    signal = true;
    await page.reload();

    const card = page
      .getByRole('alert')
      .filter({ hasText: `The trip at ${shopName}` });
    await expect(card).toHaveCount(1);
    expect(answered).toBe(1);
    expect(await entryIds(request, accountId)).toHaveLength(saved ? 1 : 0);

    await card.getByRole('button', { name: 'Log as expense' }).click();
    await expect(card).toHaveCount(0);
    expect(await entryIds(request, accountId)).toHaveLength(1);
    const account = (await runAccounts(request)).find(
      ({ id }) => id === accountId
    );
    expect(account?.balance).toBe(-AMOUNT);
  });
}

test('a trip saved behind an error keeps its first amount, and the message says so', async ({
  page,
  request,
}) => {
  const { id: accountId, name } = await addRunAccount(request);
  const { shopName } = await tickRunItem(request, name);

  let hidden = true;
  await page.route('**/api/shopping/trips', async (route) => {
    if (route.request().method() !== 'POST' || !hidden) return route.fallback();
    expect((await route.fetch()).ok()).toBe(true);
    await route.fulfill({ status: 504, body: 'gateway timeout' });
  });

  const dialog = await fillFinishTrip(page, shopName, name);
  const finish = dialog.getByRole('button', { name: 'Finish trip' });
  await finish.click();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);
  await expect(finish).toBeEnabled();

  hidden = false;
  await dialog.getByRole('textbox', { name: /^Amount/ }).fill('4.56');
  await finish.click();
  await expect(page).toHaveURL(/\/shopping\/trips\/[^/]+$/);
  // Whichever amount it names, so that a wrong one shows in the failure.
  const message = await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: /1\.23|4\.56/ })
    .innerText();
  expect(message).toContain('already saved');
  expect(message).toContain('1.23');
  expect(message).not.toContain('4.56');

  expect(await entryIds(request, accountId)).toHaveLength(1);
  const account = (await runAccounts(request)).find(
    ({ id }) => id === accountId
  );
  expect(account?.balance).toBe(-AMOUNT);
});
