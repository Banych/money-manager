import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

/** Only accounts a run of this file made carry a name of this shape. */
const RUN_NAME = /^e2e transfer \d+ (from|to)$/;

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

test.afterEach(async ({ request }) => {
  // Whatever this or an earlier failed run left: the transfers, then the
  // accounts, whose balances are zero again without them.
  const response = await request.get('/api/accounts');
  expect(response.status()).toBe(200);
  const accounts = (await response.json()).filter((account: { name: string }) =>
    RUN_NAME.test(account.name)
  );
  for (const account of accounts) {
    for (const id of await entryIds(request, account.id)) {
      // A side is refused with its transfer's id; that delete takes both.
      const refused = await request.delete(`/api/transactions/${id}`);
      expect(refused.status()).toBe(409);
      const { transferId } = await refused.json();
      const gone = await request.delete(`/api/transfers/${transferId}`);
      expect(gone.ok()).toBe(true);
    }
  }
  for (const account of accounts) {
    const gone = await request.delete(`/api/accounts/${account.id}?entries=0`);
    expect(gone.status()).toBe(204);
  }
});

/** Two new accounts: where the money leaves, and where it goes. */
async function newAccounts(request: APIRequestContext, stamp: number) {
  const ids: string[] = [];
  for (const end of ['from', 'to']) {
    const created = await request.post('/api/accounts', {
      data: {
        name: `e2e transfer ${stamp} ${end}`,
        balance: 0,
        currency: 'EUR',
        type: 'BANK_ACCOUNT',
      },
    });
    expect(created.status()).toBe(201);
    ids.push((await created.json()).id);
  }
  return ids;
}

/**
 * Fills in a transfer between two new accounts. The server saves every
 * send; while `lost()` is true its answer never reaches the page.
 */
async function openTransfer(
  page: Page,
  request: APIRequestContext,
  lost: (send: number) => boolean
) {
  const stamp = Date.now();
  const ids = await newAccounts(request, stamp);
  let sends = 0;
  await page.route('**/api/transfers', async (route) => {
    sends += 1;
    const send = sends;
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    if (lost(send)) await route.abort();
    else await route.fulfill({ response });
  });
  await page.goto(`/transactions/new?type=TRANSFER&from=${ids[0]}`);
  await page.waitForLoadState('networkidle');
  await page.locator('#transfer-amount').fill('1.23');
  await page.locator('#transfer-to').click();
  await page.getByRole('option', { name: `e2e transfer ${stamp} to` }).click();
  return {
    submit: page.getByRole('button', { name: 'Move money' }),
    saved: async () => ({
      sends,
      left: (await entryIds(request, ids[0])).length,
      arrived: (await entryIds(request, ids[1])).length,
    }),
  };
}

test('a transfer whose answer is lost is saved once', async ({
  page,
  request,
}) => {
  const { submit, saved } = await openTransfer(
    page,
    request,
    (send) => send === 1
  );
  await submit.click();
  // Saved or not, the form says so once it stops sending.
  await expect(
    page
      .locator('[data-sonner-toast]')
      .or(page.locator('form').getByRole('alert'))
      .first()
  ).toBeVisible();
  expect(await saved()).toMatchObject({ left: 1, arrived: 1 });
});

test('a second tap after a lost answer does not save a transfer twice', async ({
  page,
  request,
}) => {
  let lost = true;
  const { submit, saved } = await openTransfer(page, request, () => lost);
  await submit.click();
  await expect(page.locator('form').getByRole('alert')).toBeVisible();
  lost = false;
  await submit.click();
  await expect(page.locator('[data-sonner-toast]')).toBeVisible();
  expect(await saved()).toEqual({ sends: 2, left: 1, arrived: 1 });
});

/** The "+" dialog over the accounts list, with a transfer filled in. */
async function openTransferDialog(page: Page, stamp: number) {
  await page.goto('/accounts');
  // A tap before the page is hydrated loads the full page, not the dialog.
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Add transaction' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Transfer', exact: true }).click();
  await dialog.locator('#transfer-amount').fill('1.23');
  for (const end of ['from', 'to']) {
    await dialog.locator(`#transfer-${end}`).click();
    await page
      .getByRole('option', { name: `e2e transfer ${stamp} ${end}` })
      .click();
  }
  return dialog;
}

test('a transfer with no answer after its dialog closed says so and shows the balance', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  await newAccounts(request, stamp);
  let cut = () => {};
  const closed = new Promise<void>((resolve) => {
    cut = resolve;
  });
  await page.route('**/api/transfers', async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await closed;
    await route.abort();
  });
  const dialog = await openTransferDialog(page, stamp);
  const row = page
    .getByRole('link')
    .filter({ hasText: `e2e transfer ${stamp} from` });
  const sent = page.waitForRequest('**/api/transfers');
  await dialog.getByRole('button', { name: 'Move money' }).click();
  await sent;
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('0.00');
  cut();
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'check the account before you add it again'
  );
  await expect(row).toContainText('1.23');
});

test('a transfer saved after its dialog closed says so', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  await newAccounts(request, stamp);
  let answer = () => {};
  const closed = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route('**/api/transfers', async (route) => {
    const response = await route.fetch();
    await closed;
    await route.fulfill({ response });
  });
  const dialog = await openTransferDialog(page, stamp);
  const sent = page.waitForRequest('**/api/transfers');
  await dialog.getByRole('button', { name: 'Move money' }).click();
  await sent;
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  answer();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Moved');
});

for (const signal of ['stays', 'drops too'] as const) {
  test(`a second tap in the dialog after a lost answer saves nothing more (the signal ${signal})`, async ({
    page,
    request,
    context,
  }) => {
    const stamp = Date.now();
    const [fromAccountId] = await newAccounts(request, stamp);
    let sends = 0;
    await page.route('**/api/transfers', async (route) => {
      sends += 1;
      const lost = sends === 1;
      const response = await route.fetch();
      if (!lost) return route.fulfill({ response });
      if (signal === 'drops too') await context.setOffline(true);
      await route.abort();
    });
    const dialog = await openTransferDialog(page, stamp);
    const submit = dialog.getByRole('button', { name: 'Move money' });
    await submit.click();
    const alert = dialog.getByRole('alert');
    await expect(alert).toContainText('may have been saved');
    // Whole, above the buttons: their bar used to cover it.
    const text = (await alert.boundingBox())!;
    const button = (await submit.boundingBox())!;
    expect(text.y + text.height).toBeLessThanOrEqual(button.y);
    if (signal === 'drops too') {
      // Long enough for a refresh to have failed and loaded the page.
      await page.waitForTimeout(3_000);
      await expect(dialog.locator('#transfer-amount')).toHaveValue('1.23');
      await context.setOffline(false);
    }
    // The page behind (hidden from roles by the dialog) renders again; the
    // form keeps what was typed.
    await expect(
      page.locator('a').filter({ hasText: `e2e transfer ${stamp} from` })
    ).toContainText('1.23');
    await expect(dialog.locator('#transfer-amount')).toHaveValue('1.23');
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
    await submit.click();
    await expect(page.locator('[data-sonner-toast]')).toContainText('Moved');
    await expect(dialog).toBeHidden();
    expect(sends).toBe(2);
    expect(await entryIds(request, fromAccountId)).toHaveLength(1);
  });
}

test('a transfer saved behind a server error says so and is not saved twice', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const [fromAccountId] = await newAccounts(request, stamp);
  let sends = 0;
  await page.route('**/api/transfers', async (route) => {
    sends += 1;
    const first = sends === 1;
    const response = await route.fetch();
    if (!first) return route.fulfill({ response });
    // 201, or 200 when a slow commit hid the save from the route itself.
    expect(response.ok()).toBe(true);
    await route.fulfill({
      status: 500,
      json: { error: 'Internal Server Error' },
    });
  });
  const dialog = await openTransferDialog(page, stamp);
  const submit = dialog.getByRole('button', { name: 'Move money' });
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('may have been saved');
  // The page behind shows the balance as it is now.
  await expect(
    page.locator('a').filter({ hasText: `e2e transfer ${stamp} from` })
  ).toContainText('1.23');
  await submit.click();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Moved');
  expect(sends).toBe(2);
  expect(await entryIds(request, fromAccountId)).toHaveLength(1);
});

test('two sends of one transfer at the same time save it once', async ({
  request,
}) => {
  const stamp = Date.now();
  const [fromAccountId, toAccountId] = await newAccounts(request, stamp);
  const data = {
    fromAccountId,
    toAccountId,
    amount: 1.23,
    date: new Date(stamp - 60_000).toISOString(),
    clientId: `e2e-transfer-${stamp}`,
  };
  const answers = await Promise.all(
    [1, 2].map(() => request.post('/api/transfers', { data }))
  );
  expect(answers.map((answer) => answer.status()).sort()).toEqual([200, 201]);
  const [first, second] = await Promise.all(answers.map((a) => a.json()));
  expect(second.id).toBe(first.id);
  expect(await entryIds(request, fromAccountId)).toHaveLength(1);
  expect(await entryIds(request, toAccountId)).toHaveLength(1);
});
