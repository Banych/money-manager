import { expect, test } from '@playwright/test';

// The narrowest common phone width, where the status used to wrap (issue 217).
test.use({ viewport: { width: 390, height: 844 } });

test('each account row keeps its check status on one line, never-checked in neutral', async ({
  page,
}) => {
  await page.goto('/accounts');
  const rows = page.locator('a[href^="/accounts/c"]');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(0);

  for (const row of await rows.all()) {
    // The second line under the name: last entry and check status.
    const status = row.locator('span.text-xs');
    const { height, lineHeight } = await status.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
    }));
    expect(height).toBeLessThan(lineHeight * 1.5);
  }

  for (const label of await page.getByText('Not checked yet').all()) {
    const same = await label.evaluate(
      (el) =>
        getComputedStyle(el).color === getComputedStyle(el.parentElement!).color
    );
    expect(same).toBe(true);
  }
});
