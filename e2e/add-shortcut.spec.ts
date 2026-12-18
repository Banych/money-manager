import { expect, test } from '@playwright/test';

// The home-screen "Add expense" shortcut (docs/phone-shortcuts.md) opens the
// add form as a fresh page: no app page behind it, and on the iPhone a
// Safari with no session yet.
const SHORTCUT = '/transactions/new?type=EXPENSE';

test('the manifest offers the shortcut', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.shortcuts).toEqual([
    expect.objectContaining({ name: 'Add expense', url: SHORTCUT }),
  ]);
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the shortcut asks to sign in and comes back to the form', async ({
    page,
  }) => {
    await page.goto(SHORTCUT);
    await expect(page).toHaveURL(/\/auth\/signin\?/);
    expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe(SHORTCUT);
  });
});

test.describe('signed in', () => {
  test('the shortcut opens an expense form whose back arrow goes Home', async ({
    page,
  }) => {
    await page.goto(SHORTCUT);
    await expect(page).toHaveTitle('Add entry - Money Manager');
    await expect(
      page.getByRole('button', { name: 'Expense', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');
    // Opened straight from the home screen: nothing to go back to.
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
