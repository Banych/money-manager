import { expect, test } from '@playwright/test';

// The narrowest common phone width, where the status used to wrap (issue 217).
test.use({ viewport: { width: 390, height: 844 } });

test('each account row keeps its check status on one line, inside its column', async ({
  page,
}) => {
  await page.goto('/accounts');
  const rows = page.locator('a[href^="/accounts/c"]');
  await expect(rows.first()).toBeVisible();

  for (const row of await rows.all()) {
    // The second line under the name: last entry and check status.
    const status = row.locator('span.text-xs');
    const box = await status.evaluate((el) => {
      const column = el.parentElement!.getBoundingClientRect();
      const label = el.lastElementChild!.getBoundingClientRect();
      return {
        height: el.getBoundingClientRect().height,
        lineHeight: parseFloat(getComputedStyle(el).lineHeight),
        labelRight: label.right,
        columnRight: column.right,
      };
    });
    expect(box.height).toBeLessThan(box.lineHeight * 1.5);
    // Never over the balance line beside it.
    expect(box.labelRight).toBeLessThanOrEqual(box.columnRight + 0.5);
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
