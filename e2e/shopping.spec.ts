import { expect, test, type APIRequestContext } from '@playwright/test';

interface ListItem {
  id: string;
  note: string | null;
  kind: { name: string };
}

/** Kinds the seed creates; the test adds one that is not on the list now. */
const SEED_KINDS = [
  'Rice',
  'Pasta',
  'Oil',
  'Coconut milk',
  'Parmesan',
  'Chicken wings',
];

async function openList(request: APIRequestContext): Promise<ListItem[]> {
  const response = await request.get('/api/shopping/items');
  expect(response.status()).toBe(200);
  return response.json();
}

/** The other seed kinds, for a list long enough to scroll. */
const MORE_SEED_KINDS = [
  'Onions',
  'Garlic',
  'Tomatoes',
  'Apples',
  'Milk',
  'Bread',
];

/**
 * Every row a run adds carries a note of this shape ("e2e <digits>", then
 * optionally more words), and only those are swept.
 */
const RUN_NOTE = /^e2e \d+(?: .*)?$/;
const note = `e2e ${Date.now()}`;

test.afterEach(async ({ request }) => {
  // Whatever this or an earlier failed run left behind, by its note. A
  // delete that fails fails the test, so a leftover row is never silent.
  for (const item of await openList(request)) {
    if (item.note && RUN_NOTE.test(item.note)) {
      const response = await request.delete(`/api/shopping/items/${item.id}`);
      expect([204, 404]).toContain(response.status());
    }
  }
});

test('add, tick, untick and delete an item', async ({ page, request }) => {
  const onList = new Set(
    (await openList(request)).map((item) => item.kind.name.toLowerCase())
  );
  const kind = SEED_KINDS.find((name) => !onList.has(name.toLowerCase()));
  test.skip(!kind, 'every seed kind is on the list already');

  await page.goto('/shopping');
  const form = page.getByRole('form', { name: 'Add to the list' });
  await form.getByRole('textbox', { name: 'Item' }).fill(kind!);
  await form.getByRole('button', { name: 'Brand, quantity and note' }).click();
  await form.getByRole('textbox', { name: 'Note' }).fill(note);
  await form.getByRole('button', { name: 'Add', exact: true }).click();

  const tick = page.getByRole('button', { name: `Tick ${kind}`, exact: true });
  await expect(tick).toBeVisible();
  await expect
    .poll(async () => (await openList(request)).some((i) => i.note === note))
    .toBe(true);

  await tick.click();
  const untick = page.getByRole('button', {
    name: `Untick ${kind}`,
    exact: true,
  });
  await expect(untick).toHaveAttribute('aria-pressed', 'true');

  await untick.click();
  await expect(tick).toHaveAttribute('aria-pressed', 'false');

  await page
    .getByRole('button', { name: `Delete ${kind}`, exact: true })
    .click();
  await expect(tick).toHaveCount(0);
  await expect
    .poll(async () => (await openList(request)).some((i) => i.note === note))
    .toBe(false);
});

async function addItem(
  request: APIRequestContext,
  kindName: string,
  itemNote: string
) {
  const response = await request.post('/api/shopping/items', {
    data: { kindName, note: itemNote },
  });
  expect(response.status()).toBe(201);
}

for (const view of ['rows', 'tiles'] as const) {
  test(`the Finish trip bar leaves the last line clear (${view})`, async ({
    page,
    request,
  }) => {
    const onList = new Set(
      (await openList(request)).map((item) => item.kind.name.toLowerCase())
    );
    // A kind alone on its line, so its note shows under it.
    const kind = [...SEED_KINDS, ...MORE_SEED_KINDS].find(
      (name) => !onList.has(name.toLowerCase())
    );
    test.skip(!kind, 'every seed kind is on the list already');
    const longNote =
      `${note} the long one from the shop by the station, ` +
      'the green packet on the bottom shelf, not the red one';
    await addItem(request, kind!, longNote);
    for (const name of [...SEED_KINDS, ...MORE_SEED_KINDS]) {
      if (name !== kind) await addItem(request, name, note);
    }

    await page.addInitScript((value) => {
      localStorage.setItem('money-manager:shopping-view', value);
    }, view);
    await page.goto('/shopping');

    if (view === 'rows') {
      // A long note wraps instead of being cut off.
      const noteText = page.getByText(longNote, { exact: true });
      await expect(noteText).toBeVisible();
      expect(
        await noteText.evaluate((el) => el.scrollWidth <= el.clientWidth)
      ).toBe(true);
    }

    await page
      .getByRole('button', { name: `Tick ${kind}`, exact: true })
      .click();
    const bar = page.getByRole('button', { name: /^Finish trip/ });
    await expect(bar).toBeVisible();

    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight)
    );
    const ticks = page.getByRole('button', { name: /^(Tick|Untick) / });
    const last = ticks.last();
    await expect(last).toBeInViewport();
    const lastBox = (await last.boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(barBox.y);
  });
}
