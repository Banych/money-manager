import { expect, test } from '@playwright/test';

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
