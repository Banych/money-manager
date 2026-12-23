import { expect, test, type Page } from '@playwright/test';

/**
 * The entry form's modal holds selects and a calendar, each a layer of its
 * own over the dialog. Escape or a tap outside closes the top layer only:
 * closing the dialog too would lose what was typed. Radix keeps that order in
 * its dismissable-layer package, so two installed versions of it (one under
 * the dialog, another under the popover) do not know of each other's layers.
 * Read-only: nothing is saved.
 */
// The zone cookie preset, so no first-visit refresh re-renders the page
// while the dialog opens.
const ZONE = 'Europe/Warsaw';
test.use({ timezoneId: ZONE });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'tz', value: ZONE, url: baseURL }]);
});

async function openEntryModal(page: Page) {
  await page.goto('/dashboard');
  // A tap before the page is hydrated loads the full page, not the dialog.
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Add transaction' }).click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await expect(dialog).toBeVisible();
  const amount = dialog.getByPlaceholder('0.00');
  await amount.fill('12.5');
  return { dialog, amount };
}

const layers = {
  calendar: {
    trigger: /^\d{1,2} [A-Z][a-z]{2} \d{4}$/,
    role: 'button',
    content: '[data-slot="popover-content"]',
  },
  select: {
    trigger: 'Category',
    role: 'combobox',
    content: '[data-slot="select-content"]',
  },
} as const;

for (const [name, layer] of Object.entries(layers)) {
  for (const way of ['Escape', 'a tap outside'] as const) {
    test(`${way} closes the ${name} and keeps the entry form`, async ({
      page,
    }) => {
      const { dialog, amount } = await openEntryModal(page);
      await dialog.getByRole(layer.role, { name: layer.trigger }).click();
      const content = page.locator(layer.content);
      await expect(content).toBeVisible();

      if (way === 'Escape') await page.keyboard.press('Escape');
      // The corner of the screen, outside the dialog as well.
      else await page.mouse.click(3, 3);

      await expect(content).toBeHidden();
      // Closing the dialog plays an animation first: give it time to show.
      await page.waitForTimeout(1000);
      await expect(dialog).toBeVisible();
      await expect(amount).toHaveValue('12.5');
    });
  }
}

test('a day tapped in the calendar is taken, in the modal', async ({
  page,
}) => {
  const { dialog, amount } = await openEntryModal(page);
  const day = dialog.getByRole('button', { name: layers.calendar.trigger });
  const before = await day.textContent();
  await day.click();
  const content = page.locator(layers.calendar.content);
  await content
    .locator('button[data-day]:not([data-selected-single="true"])')
    .first()
    .click();
  await expect(content).toBeHidden();
  await expect(day).not.toHaveText(before ?? '');
  await expect(amount).toHaveValue('12.5');
});
