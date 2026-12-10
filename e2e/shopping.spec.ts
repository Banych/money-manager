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

const note = `e2e ${Date.now()}`;

test.afterEach(async ({ request }) => {
  // Whatever the test left behind, by its note.
  for (const item of await openList(request)) {
    if (item.note === note) {
      await request.delete(`/api/shopping/items/${item.id}`);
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

  const tick = page.getByRole('button', { name: `Tick ${kind}` });
  await expect(tick).toBeVisible();
  await expect
    .poll(async () => (await openList(request)).some((i) => i.note === note))
    .toBe(true);

  await tick.click();
  const untick = page.getByRole('button', { name: `Untick ${kind}` });
  await expect(untick).toHaveAttribute('aria-pressed', 'true');

  await untick.click();
  await expect(tick).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: `Delete ${kind}` }).click();
  await expect(tick).toHaveCount(0);
  await expect
    .poll(async () => (await openList(request)).some((i) => i.note === note))
    .toBe(false);
});
