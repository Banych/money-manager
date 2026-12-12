import { expect, test, type APIRequestContext } from '@playwright/test';

/** A seed entry; its date is put back after the test. */
const ENTRY = 'cseedtx01';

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
  const day = page.getByRole('button', { name: /^\d{4}-\d{2}-\d{2}$/ });
  const dayText = await day.textContent();

  // Both controls are thumb-sized (44 px) on the phone.
  for (const control of [time, day]) {
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }

  // Earlier than the seed's time on the same day, so never in the future.
  const target = (await time.inputValue()) === '08:15' ? '07:15' : '08:15';
  await time.fill(target);
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect.poll(() => entryDate(request)).not.toBe(original);

  await page.goto(`/transactions/${ENTRY}/edit`);
  await expect(time).toHaveValue(target);
  await expect(day).toHaveText(dayText ?? '');
});
