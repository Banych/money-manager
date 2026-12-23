import { expect, test, type APIRequestContext } from '@playwright/test';

// The narrowest common phone width, where the status used to wrap (issue 217).
test.use({ viewport: { width: 390, height: 844 } });

test('each account row shows its check status whole, inside its column', async ({
  page,
}) => {
  await page.goto('/accounts');
  const rows = page.locator('a[href^="/accounts/c"]');
  await expect(rows.first()).toBeVisible();

  for (const row of await rows.all()) {
    // The line under the name: last entry, then the check status.
    const label = row.locator('span.text-xs > span').last();
    const box = await label.evaluate((el) => {
      const column = el.parentElement!.getBoundingClientRect();
      const own = el.getBoundingClientRect();
      return {
        text: el.textContent,
        height: own.height,
        lineHeight: parseFloat(getComputedStyle(el).lineHeight),
        cut: el.scrollWidth > el.clientWidth,
        widths: `${el.scrollWidth}/${el.clientWidth}/${own.width}`,
        right: own.right,
        columnRight: column.right,
      };
    });
    // One line, not cut short, inside the row.
    expect(box.height, box.text ?? '').toBeLessThan(box.lineHeight * 1.5);
    expect(box.cut, `${box.text} ${box.widths}`).toBe(false);
    expect(box.right).toBeLessThanOrEqual(box.columnRight + 0.5);
  }
});

test('an account never checked shows its status in the neutral colour', async ({
  page,
}) => {
  await page.goto('/accounts');
  await expect(page.locator('a[href^="/accounts/c"]').first()).toBeVisible();
  const labels = await page.getByText('Not checked yet').all();
  test.skip(labels.length === 0, 'every account on this database has a check');
  for (const label of labels) {
    const same = await label.evaluate(
      (el) =>
        getComputedStyle(el).color === getComputedStyle(el.parentElement!).color
    );
    expect(same).toBe(true);
  }
});

test.describe('deleting an account', () => {
  /** Only accounts a run of this test made carry a name of this shape. */
  const RUN_NAME = /^e2e \d+$/;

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

  /** Money in and the same out: the balance stays zero. */
  async function addPair(request: APIRequestContext, accountId: string) {
    for (const type of ['INCOME', 'EXPENSE']) {
      const response = await request.post('/api/transactions', {
        data: { accountId, type, amount: 5, date: new Date().toISOString() },
      });
      expect(response.status()).toBe(201);
    }
  }

  test.afterEach(async ({ request }) => {
    // Whatever this or an earlier failed run left: the entries, then the
    // account, whose balance is zero again without them.
    const response = await request.get('/api/accounts');
    expect(response.status()).toBe(200);
    for (const account of await response.json()) {
      if (!RUN_NAME.test(account.name)) continue;
      for (const id of await entryIds(request, account.id)) {
        const gone = await request.delete(`/api/transactions/${id}`);
        expect([200, 204, 404]).toContain(gone.status());
      }
      const gone = await request.delete(
        `/api/accounts/${account.id}?entries=0`
      );
      expect([204, 404]).toContain(gone.status());
    }
  });

  test('asks again when entries were added after the dialog opened', async ({
    page,
    request,
  }) => {
    const name = `e2e ${Date.now()}`;
    const created = await request.post('/api/accounts', {
      data: { name, balance: 0, currency: 'EUR', type: 'BANK_ACCOUNT' },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();

    await page.goto(`/accounts/${id}`);
    await page.getByRole('button', { name: 'Delete account' }).click();
    const dialog = page.getByRole('alertdialog');
    const typed = dialog.getByRole('textbox', { name: 'Account name' });
    const confirm = dialog.getByRole('button', { name: 'Confirm' });
    await expect(dialog).toContainText('has no entries');

    // The partner adds two entries that net to zero.
    await addPair(request, id);
    await confirm.click();
    await expect(dialog).toContainText('have changed');
    await expect(dialog).toContainText('its 2 entries');
    await expect(typed).toHaveValue('');
    // The sentence points at the dialog, so no toast repeats it.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);

    // The page behind shows them too: its list, and its server-made totals.
    const entries = page.locator('a[href^="/transactions/c"]');
    const month = page.locator('section[aria-labelledby="this-month"]');
    await expect(entries).toHaveCount(2);
    await expect(month).toContainText('5.00');

    // Two more, and the page behind refreshes: the open dialog keeps what
    // it says and the name typed under it.
    await typed.fill(name);
    await addPair(request, id);
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    );
    // The totals come with the same render as the count the button gets.
    await expect(month).toContainText('10.00');
    await expect(entries).toHaveCount(4);
    await expect(dialog).toContainText('its 2 entries');
    await expect(typed).toHaveValue(name);

    // Refused again, on a slow connection: Escape must not close the dialog
    // while the delete runs, or nobody sees the refusal. Then the new number,
    // and the name has to be typed again.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route(`**/api/accounts/${id}?entries=2`, async (route) => {
      await held;
      await route.continue();
    });
    await confirm.click();
    await expect(
      dialog.getByRole('button', { name: 'Deleting...' })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    answer();
    await expect(dialog).toContainText('its 4 entries');
    await expect(typed).toHaveValue('');

    await typed.fill(name);
    await confirm.click();
    await expect(page).toHaveURL(/\/accounts$/);
    const gone = await request.get(`/api/accounts/${id}`);
    expect(gone.status()).toBe(404);
  });
});
