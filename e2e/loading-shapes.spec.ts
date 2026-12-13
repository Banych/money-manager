import {
  devices,
  expect,
  test,
  type Browser,
  type Page,
} from '@playwright/test';
import { STORAGE_STATE } from '../playwright.config';

/**
 * Loading outlines that match their pages (issue 220): the page must not
 * jump when its content replaces the outline, and text must never fall back
 * to a serif face while Archivo loads.
 *
 * The outline is caught on a full load with JavaScript off: the server
 * streams `loading.tsx` first and the page after it in a hidden div, and
 * without scripts nothing swaps them, so the outline stays on screen.
 */

const ENTRY = 'cseedtx01';
/** How far a shape may sit from the part it stands for, in px. */
const TOLERANCE = 6;

type Box = { y: number; height: number };

/** Boxes measured from the bottom of the top bar, whose content differs. */
async function boxesBelowTopBar(page: Page, selector: string): Promise<Box[]> {
  return page.evaluate((selector) => {
    const bar = document.querySelector('[data-top-bar]');
    const top = bar ? bar.getBoundingClientRect().bottom : 0;
    return [...document.querySelectorAll(selector)]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          y: Math.round(rect.top - top),
          height: Math.round(rect.height),
        };
      });
  }, selector);
}

/** The outline `path` shows before its page arrives. */
async function outline(browser: Browser, baseURL: string, path: string) {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    baseURL,
    storageState: STORAGE_STATE,
    javaScriptEnabled: false,
  });
  const page = await context.newPage();
  await page.goto(path);
  await expect(page.getByRole('status')).toHaveText('Loading…');
  return { page, close: () => context.close() };
}

function expectClose(actual: Box[], expected: Box[]) {
  expect(actual.length).toBe(expected.length);
  actual.forEach((box, index) => {
    expect(Math.abs(box.y - expected[index].y)).toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(box.height - expected[index].height)).toBeLessThanOrEqual(
      TOLERANCE
    );
  });
}

test("the edit outline has the form's six fields where they land", async ({
  browser,
  baseURL,
  page,
}) => {
  const path = `/transactions/${ENTRY}/edit`;
  const shapes = await outline(browser, baseURL!, path);
  const outlined = await boxesBelowTopBar(shapes.page, '[data-shape="field"]');
  await shapes.close();

  await page.goto(path);
  await expect(
    page.getByLabel('Amount').filter({ visible: true })
  ).toBeVisible();
  const fields = await boxesBelowTopBar(page, 'form [data-slot="form-item"]');
  expect(fields).toHaveLength(6);
  expectClose(outlined, fields);
});

test('the report outline has the currency chips above the hero', async ({
  browser,
  baseURL,
  page,
}) => {
  // The seed keeps EUR and PLN entries; asking for each in turn gives a
  // month with two chips whichever one has spending this month.
  let path = '/reports?currency=EUR';
  await page.goto(path);
  const chips = page.getByRole('navigation', { name: 'Currency' });
  if ((await chips.count()) === 0) {
    path = '/reports?currency=PLN';
    await page.goto(path);
  }
  await expect(chips).toBeVisible();
  const landed = [
    ...(await boxesBelowTopBar(page, 'nav[aria-label="Currency"]')),
    ...(await boxesBelowTopBar(page, 'section[aria-label^="Spent in"]')),
  ];

  const shapes = await outline(browser, baseURL!, path);
  const outlined = [
    ...(await boxesBelowTopBar(shapes.page, '[data-shape="chips"]')),
    ...(await boxesBelowTopBar(shapes.page, '[data-shape="hero"]')),
  ];
  await shapes.close();
  // Where the hero starts matters; its height follows the month's figures.
  expect(outlined).toHaveLength(2);
  expectClose([outlined[0]], [landed[0]]);
  expect(Math.abs(outlined[1].y - landed[1].y)).toBeLessThanOrEqual(TOLERANCE);
});

test('text never falls back to a serif face', async ({ page }) => {
  await page.goto('/dashboard');
  const families = await page.evaluate(() => [
    getComputedStyle(document.documentElement).fontFamily,
    getComputedStyle(document.body).fontFamily,
  ]);
  for (const family of families) {
    expect(family).toMatch(/^"?Archivo"?,/);
    expect(family).toMatch(/sans-serif$/);
  }
});
