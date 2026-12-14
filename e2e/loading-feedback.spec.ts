import { expect, test, type Page } from '@playwright/test';

/**
 * Slow-connection feedback (issue 220): a tap that changes only the search
 * part keeps the old page on screen while the server renders, and the top
 * bar used to say "Loading..." while the session loaded. Requests are held
 * back here to stand in for a slow network.
 */

const HOLD_MS = 1_500;

/** Holds back the page's own render request (not prefetches) for a while. */
async function slowRender(page: Page, path: RegExp) {
  await page.route(path, async (route) => {
    const headers = route.request().headers();
    if (headers['rsc'] && !headers['next-router-prefetch']) {
      await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
    }
    await route.continue();
  });
}

test('a month tap dims the report until the month lands', async ({ page }) => {
  await page.goto('/reports');
  // Hydrated, so the tap is a client navigation, not a full page load.
  await page.waitForLoadState('networkidle');
  const heading = page.getByRole('heading', { level: 1 });
  const before = await heading.textContent();
  await slowRender(page, /\/reports\?/);

  const previous = page.getByRole('link', { name: /^Previous month/ });
  await previous.click();

  const busy = page.locator('[aria-busy="true"]');
  await expect(busy).toHaveCount(1);
  // The tapped link itself shows it is waiting.
  await expect(previous.locator('[data-link-pending]')).toHaveCount(1);
  // Still the old month while it waits: the feedback is the only change.
  await expect(heading).toHaveText(before ?? '');

  await expect(page).toHaveURL(/month=/);
  await expect(heading).not.toHaveText(before ?? '');
  await expect(busy).toHaveCount(0);
});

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
