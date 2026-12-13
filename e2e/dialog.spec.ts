import { expect, test, type Page } from '@playwright/test';

// A short phone screen, so the "+" form is taller than the dialog and has to
// scroll inside it. At this height the old dialog box scrolled by 6 px
// (issue 222).
test.use({ viewport: { width: 412, height: 500 } });

// The zone cookie preset, so no first-visit refresh re-renders the page
// while the dialog opens or is measured.
const ZONE = 'Europe/Warsaw';
test.use({ timezoneId: ZONE });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'tz', value: ZONE, url: baseURL }]);
});

async function openAddEntry(page: Page) {
  await page.goto('/dashboard');
  // A tap before the page is hydrated loads the full page, not the dialog.
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Add transaction' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Amount')).toBeVisible();
  // The box zooms in; measure it once it has settled.
  await dialog.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished))
  );
  return dialog;
}

test('the "+" dialog box itself never scrolls, so it cannot jiggle', async ({
  page,
}) => {
  const dialog = await openAddEntry(page);
  // The box, and the body that holds the header and the form: only the
  // form scrolls. A clipped box with something sticking out can still be
  // scrolled by focus, so nothing may stick out either.
  for (const part of [dialog, dialog.locator('[data-slot="dialog-body"]')]) {
    const box = await part.evaluate((el) => ({
      overflow: el.scrollHeight - el.clientHeight,
      scrollable: getComputedStyle(el).overflowY,
    }));
    expect(box.overflow).toBeLessThanOrEqual(0);
    expect(['hidden', 'clip', 'visible']).toContain(box.scrollable);
  }
});

test('the close button stays in place while the dialog scrolls', async ({
  page,
}) => {
  const dialog = await openAddEntry(page);
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  const before = await close.boundingBox();
  expect(before).not.toBeNull();

  // Every part of the dialog that scrolls, scrolled to its end.
  const scrolled = await dialog.evaluate((root) => {
    let moved = 0;
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.scrollHeight > el.clientHeight) {
        el.scrollTop = el.scrollHeight;
        moved += el.scrollTop;
      }
    }
    return moved;
  });
  // The form is taller than this screen, so something did scroll.
  expect(scrolled).toBeGreaterThan(0);

  const after = await close.boundingBox();
  expect(after?.y).toBe(before?.y);
  await expect(close).toBeInViewport();
});
