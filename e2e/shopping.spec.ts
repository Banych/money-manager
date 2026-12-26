import { expect, test, type APIRequestContext } from '@playwright/test';

interface ListItem {
  id: string;
  note: string | null;
  checkedAt: string | null;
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
    // Words and one unbroken run, which must wrap too.
    const longNote =
      `${note} the long one from the shop by the station, ` +
      'the green packet on the bottom shelf ' +
      'Brand-Gluten-Free-Wholegrain-Fusilli-Organic-500g-Value-Pack';
    await addItem(request, kind!, longNote);
    for (const name of [...SEED_KINDS, ...MORE_SEED_KINDS]) {
      if (name !== kind) await addItem(request, name, note);
    }

    await page.addInitScript((value) => {
      localStorage.setItem('money-manager:shopping-view', value);
    }, view);
    await page.goto('/shopping');

    // Rows keep a delete button on every line; tiles only tick. Waiting on
    // the view also waits for hydration (the view is read in an effect).
    const remove = page.getByRole('button', {
      name: `Delete ${kind}`,
      exact: true,
    });
    if (view === 'rows') await expect(remove).toBeVisible();
    else await expect(remove).toHaveCount(0);

    if (view === 'rows') {
      // A long note wraps instead of being cut off.
      const noteText = page.getByText(longNote, { exact: true });
      await expect(noteText).toBeVisible();
      expect(
        await noteText.evaluate((el) => el.scrollWidth <= el.clientWidth)
      ).toBe(true);
    }

    // The seed may already show the bar (its own tick), so the tick itself
    // is checked, not the bar.
    const tick = page.getByRole('button', {
      name: `Tick ${kind}`,
      exact: true,
    });
    const untick = page.getByRole('button', {
      name: `Untick ${kind}`,
      exact: true,
    });
    await tick.click();
    await expect(untick).toHaveAttribute('aria-pressed', 'true');
    const bar = page.getByRole('button', { name: /^Finish trip/ });
    await expect(bar).toBeVisible();

    // Scrolled and measured together, retried until the page has settled
    // after the tick (it moves the line into your basket).
    const ticks = page.getByRole('button', { name: /^(Tick|Untick) / });
    await expect(async () => {
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight)
      );
      const lastBox = (await ticks.last().boundingBox())!;
      const barBox = (await bar.boundingBox())!;
      expect(lastBox.y + lastBox.height).toBeGreaterThan(0);
      expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(barBox.y);
    }).toPass();
  });
}

/** A seed kind that is not on the list now, if any. */
async function unusedKind(request: APIRequestContext) {
  const onList = new Set(
    (await openList(request)).map((item) => item.kind.name.toLowerCase())
  );
  return [...SEED_KINDS, ...MORE_SEED_KINDS].find(
    (name) => !onList.has(name.toLowerCase())
  );
}

for (const times of [1, 2]) {
  test(`deleting a line added ${times}x with no signal says so and keeps it`, async ({
    page,
    request,
    context,
  }) => {
    const kind = await unusedKind(request);
    test.skip(!kind, 'every seed kind is on the list already');
    for (let i = 0; i < times; i++) await addItem(request, kind!, note);

    await page.goto('/shopping');
    // The delete button works only once the page is hydrated.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page
      .getByRole('button', { name: `Delete ${kind}`, exact: true })
      .click();
    if (times > 1) {
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Remove', exact: true })
        .click();
    }

    await expect(page.locator('[data-sonner-toast]')).toHaveText(
      `No signal: ${kind} stays on the list. Try again when the signal is back.`
    );
    await expect(
      page.getByRole('button', { name: `Tick ${kind}`, exact: true })
    ).toBeVisible();
    await context.setOffline(false);
    expect(
      (await openList(request)).filter((item) => item.note === note)
    ).toHaveLength(times);
  });
}

for (const ticked of [false, true]) {
  test(`Undo of a ${ticked ? 'ticked' : 'plain'} item's delete with no signal waits and is sent later`, async ({
    page,
    request,
    context,
  }) => {
    const kind = await unusedKind(request);
    test.skip(!kind, 'every seed kind is on the list already');
    await addItem(request, kind!, note);

    await page.goto('/shopping');
    await page.waitForLoadState('networkidle');
    const tick = page.getByRole('button', {
      name: `Tick ${kind}`,
      exact: true,
    });
    const untick = page.getByRole('button', {
      name: `Untick ${kind}`,
      exact: true,
    });
    const rows = async () =>
      (await openList(request)).filter((item) => item.note === note);
    if (ticked) {
      await tick.click();
      await expect
        .poll(async () => (await rows())[0]?.checkedAt ?? null)
        .not.toBeNull();
    }

    await page
      .getByRole('button', { name: `Delete ${kind}`, exact: true })
      .click();
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await expect(undo).toBeVisible();
    await expect.poll(async () => (await rows()).length).toBe(0);
    await context.setOffline(true);
    await undo.click();

    await expect(ticked ? untick : tick).toBeVisible();
    await expect(page.getByText('Failed to fetch')).toHaveCount(0);

    await context.setOffline(false);
    await expect.poll(async () => (await rows()).length).toBe(1);
    await expect
      .poll(async () => (await rows()).map((item) => item.checkedAt !== null))
      .toEqual([ticked]);
    await expect(ticked ? untick : tick).toBeVisible();
  });
}

test('deleting a line with a row still waiting says only some of it stays', async ({
  page,
  request,
  context,
}) => {
  const kind = await unusedKind(request);
  test.skip(!kind, 'every seed kind is on the list already');
  await addItem(request, kind!, note);

  await page.goto('/shopping');
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  // A second row of the line, which waits in the offline queue.
  const form = page.getByRole('form', { name: 'Add to the list' });
  await form.getByRole('textbox', { name: 'Item' }).fill(kind!);
  await form.getByRole('button', { name: 'Brand, quantity and note' }).click();
  await form.getByRole('textbox', { name: 'Note' }).fill(note);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  const tick = page.getByRole('button', { name: `Tick ${kind}`, exact: true });
  await expect(tick.getByText('added 2 times')).toBeVisible();

  await page
    .getByRole('button', { name: `Delete ${kind}`, exact: true })
    .click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove', exact: true })
    .click();

  // Deleting cancelled the waiting row; only the server's row came back.
  await expect(
    page.locator('[data-sonner-toast]').filter({ hasText: 'No signal' })
  ).toHaveText(
    `No signal: some of ${kind} stays on the list. Try again when the signal is back.`
  );
  await expect(tick).toBeVisible();
  await expect(tick.getByText('added 2 times')).toHaveCount(0);
  await context.setOffline(false);
  expect(
    (await openList(request)).filter((item) => item.note === note)
  ).toHaveLength(1);
});
