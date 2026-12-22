import { expect, test, type APIRequestContext } from '@playwright/test';

/**
 * A seed entry three days old (12:00 UTC), so an hour earlier is never in the
 * future, nor is putting it back. Its date is put back after the test.
 */
const ENTRY = 'cseedtx03';
const ZONE = 'Europe/Warsaw';

// The phone's zone, in the browser and in the cookie the server reads, so no
// first-visit refresh rewrites the form while the test types into it.
test.use({ timezoneId: ZONE });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'tz', value: ZONE, url: baseURL }]);
});

async function entryDate(request: APIRequestContext): Promise<string> {
  const response = await request.get(`/api/transactions/${ENTRY}`);
  expect(response.status()).toBe(200);
  return (await response.json()).date;
}

let original: string | undefined;

test.afterEach(async ({ request }) => {
  if (!original) return;
  const response = await request.put(`/api/transactions/${ENTRY}`, {
    data: { date: original },
  });
  expect(response.status()).toBe(200);
});

test("the time is set with the phone's own time input", async ({
  page,
  request,
}) => {
  original = await entryDate(request);
  await page.goto(`/transactions/${ENTRY}/edit`);

  // getByLabel also matches hidden elements: a refresh streams a second copy
  // of the form into a hidden div for a moment (seen after a save).
  const time = page.getByLabel('Time').filter({ visible: true });
  await expect(time).toHaveAttribute('type', 'time');
  const day = page.getByRole('button', {
    name: /^\d{1,2} [A-Z][a-z]{2} \d{4}$/,
  });
  const dayText = await day.textContent();

  // Both controls, and the calendar's days, are thumb-sized (44 px). The
  // calendar is measured after the others: while it is open, Radix hides the
  // rest of the page from role queries.
  for (const control of [time, day]) {
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  await day.click();
  const calendarDay = page.locator('button[data-day]').first();
  // Polled: the popover zooms in, so its first frames measure a little short.
  await expect
    .poll(async () => (await calendarDay.boundingBox())?.height)
    .toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await expect(calendarDay).toBeHidden();

  // An hour earlier than the entry's time, on the same day.
  const [hour, minute] = (await time.inputValue()).split(':').map(Number);
  const earlier = hour > 0 ? hour - 1 : hour + 1;
  const target = `${String(earlier).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  await time.fill(target);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => entryDate(request)).not.toBe(original);
  // After a save the full edit page goes on to the entry's page (issue 221).
  await expect(page).toHaveURL(new RegExp(`/transactions/${ENTRY}$`));
  await expect(page).toHaveTitle('Entry - Money Manager');

  await page.goto(`/transactions/${ENTRY}/edit`);
  await expect(time).toHaveValue(target);
  await expect(day).toHaveText(dayText ?? '');
});
