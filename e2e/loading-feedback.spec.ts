import { expect, test, type Page } from '@playwright/test';

/**
 * Taps that change only the search part (`?month=`, `?currency=`) are full
 * page loads: as client navigations Next 15.5's router sometimes never
 * switched to the answer, and the tap did nothing. One tap can pass by
 * luck, so each kind of link is tapped several times, and each tap must have
 * loaded a new document: a client navigation fails even when it lands.
 */

const ROUNDS = 5;

/** Loads `path` hydrated, so a link that is a client navigation acts as one. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

/** Marks the open document: gone after a full load, kept by a client navigation. */
async function markDocument(page: Page) {
  await page.evaluate(() => Object.assign(window, { beforeTap: true }));
}

/** Call once the page shows the tap's result, so the new document is in place. */
async function expectNewDocument(page: Page) {
  await page.waitForLoadState();
  expect(await page.evaluate(() => 'beforeTap' in window)).toBe(false);
}

/** "November 2026" for a report URL's `month=2026-11`. */
function monthOf(url: string): string {
  const key = new URL(url).searchParams.get('month');
  return new Intl.DateTimeFormat('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${key}-01T00:00:00Z`));
}

test('month taps on the report land every time, and Back returns', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const heading = page.getByRole('heading', { level: 1 });
  for (let round = 0; round < ROUNDS; round++) {
    await open(page, '/reports');
    const start = page.url();
    const before = (await heading.textContent()) ?? '';

    await markDocument(page);
    await page.getByRole('link', { name: /^Previous month/ }).click();
    await expect(page).toHaveURL(/month=/);
    const previous = page.url();
    await expect(heading).toHaveText(monthOf(previous));
    await expect(heading).not.toHaveText(before);
    await expectNewDocument(page);

    await page.waitForLoadState('networkidle');
    await markDocument(page);
    await page.getByRole('link', { name: /^Next month/ }).click();
    await expect(heading).toHaveText(before);
    await expectNewDocument(page);

    await page.goBack();
    await expect(page).toHaveURL(previous);
    await expect(heading).toHaveText(monthOf(previous));
    await page.goBack();
    await expect(page).toHaveURL(start);
    await expect(heading).toHaveText(before);
  }
});

test('a trend month tap lands every time', async ({ page }) => {
  test.setTimeout(240_000);
  const heading = page.getByRole('heading', { level: 1 });
  for (let round = 0; round < ROUNDS; round++) {
    await open(page, '/reports');
    const before = (await heading.textContent()) ?? '';
    // The month before the open one, which is the last column.
    const columns = page
      .getByRole('list')
      .filter({ has: page.locator('[aria-current="page"]') })
      .getByRole('link');
    const column = columns.nth((await columns.count()) - 2);
    const href = await column.getAttribute('href');
    await markDocument(page);
    await column.click();
    await expect(page).toHaveURL(new RegExp(`${href?.split('?')[1]}$`));
    await expect(heading).toHaveText(monthOf(page.url()));
    await expect(heading).not.toHaveText(before);
    await expectNewDocument(page);
  }
});

for (const [name, path] of [
  ['report', '/reports'],
  ['Home', '/dashboard'],
]) {
  test(`a currency tap on ${name} lands every time`, async ({ page }) => {
    test.setTimeout(240_000);
    const chips = page.getByRole('navigation', { name: 'Currency' });
    await open(page, path);
    test.skip(
      (await chips.count()) === 0,
      'the database has one currency with entries this month'
    );
    for (let round = 0; round < ROUNDS; round++) {
      const chip = chips.locator('a:not([aria-current])').first();
      const code = ((await chip.textContent()) ?? '').trim();
      await markDocument(page);
      await chip.click();
      await expect(page).toHaveURL(new RegExp(`currency=${code}$`));
      await expect(chips.locator('a[aria-current="true"]')).toHaveText(code);
      await expectNewDocument(page);
      await page.waitForLoadState('networkidle');
    }
  });
}

for (const [name, from, to] of [
  ['the Report tab', '/reports?month=2026-11', '/reports'],
  ['the Home tab', '/dashboard?currency=PLN', '/dashboard'],
  ['the logo', '/dashboard?currency=PLN', '/dashboard'],
  ['the Spending tab', '/transactions?type=EXPENSE', '/transactions'],
]) {
  test(`${name} on its own page drops the choice every time`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const link =
      name === 'the logo'
        ? page.locator('[data-top-bar]').getByRole('link', {
            name: 'Money Manager',
          })
        : page
            .getByRole('navigation', { name: 'Main' })
            .locator(`a[href="${to}"]`);
    for (let round = 0; round < ROUNDS; round++) {
      await open(page, from);
      await markDocument(page);
      await link.click();
      await expect(page).toHaveURL((url) => url.pathname + url.search === to);
      await expectNewDocument(page);
    }
  });
}

/**
 * Spending keeps its filters and its week in client state, so a tap that only
 * clears the address would leave them on the screen (2026-12-23: 20 of 20).
 */
test('Back after a tap on the Spending tab returns to the filter', async ({
  page,
}) => {
  const all = page.getByRole('button', { name: 'All', exact: true });
  const expenses = page.getByRole('button', { name: 'Expenses' });
  await open(page, '/transactions?type=EXPENSE');
  await expect(expenses).toHaveAttribute('aria-pressed', 'true');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Spending' })
    .click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');

  await page.goBack();
  await expect(page).toHaveURL(/\/transactions\?type=EXPENSE$/);
  await expect(expenses).toHaveAttribute('aria-pressed', 'true');
});

for (const [name, choose] of [
  [
    'a filter',
    async (page: Page) => {
      await page.getByRole('button', { name: 'Expenses' }).click();
      await expect(page).toHaveURL(/type=EXPENSE/);
    },
  ],
  [
    'an older week',
    async (page: Page) => {
      await page.getByRole('button', { name: 'Previous week' }).click();
      await expect(page).toHaveURL(/week=/);
    },
  ],
  [
    'a search just typed',
    async (page: Page) => {
      await page.getByRole('searchbox').fill('no entry is called this');
    },
  ],
] as const) {
  test(`the Spending tab shows everything again after ${name}`, async ({
    page,
  }) => {
    await open(page, '/transactions');
    await choose(page);
    await markDocument(page);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Spending' })
      .click();

    await expect(page).toHaveURL(
      (url) => url.pathname + url.search === '/transactions'
    );
    await expect(
      page.getByRole('button', { name: 'All', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('region', { name: /^Week: This week/ })
    ).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await expect(
      page.getByRole('list', { name: 'Filters in use' })
    ).toHaveCount(0);
    await expectNewDocument(page);
    // Hydration and the address effect must not bring the choice back.
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(
      (url) => url.pathname + url.search === '/transactions'
    );
  });
}

test('the top bar holds a blank while the session loads', async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/auth/session', async (route) => {
    await held;
    await route.continue();
  });

  await page.goto('/dashboard');
  const placeholder = page.locator('[data-account-placeholder]');
  await expect(placeholder).toBeVisible();
  await expect(page.getByText('Loading...')).toHaveCount(0);
  // The profile button's box, so nothing moves when the session lands.
  const box = await placeholder.boundingBox();
  expect(box?.width).toBe(44);
  expect(box?.height).toBe(44);

  release();
  await expect(placeholder).toHaveCount(0);
  // The profile menu's avatar takes its place, in the same box.
  await expect(page.locator('[data-slot="avatar"]').first()).toBeVisible();
  const trigger = await page
    .locator('[data-top-bar] [data-slot="dropdown-menu-trigger"]')
    .boundingBox();
  expect(trigger).toEqual(box);
});
