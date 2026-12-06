# UI redesign, Home screen PR: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `/dashboard` with the redesign's Home: the cobalt hero
with this month's spending by category against last month by the same day,
balance tiles per currency, the yellow shopping card and the three latest
entries, with the month taken from the phone's own time zone.

**Architecture:** Home is one server page over existing queries
(`getCategoryTotals()`, `getTransactionTotals()`, `getBalanceTotals()`,
`getAllTransactions()`) plus one new read for the shopping card. The
phone's time zone reaches the server in a `tz` cookie that a small client
component in the root layout keeps up to date; month bounds are computed in
that zone in plain functions. Every rule the screen applies is a plain
function in `src/lib/`; the components only lay out what they return. A
client component refreshes the page after a mutation (the add modal closes
with `router.back()`, which does not re-render a server page) and when the
app comes back into view (the partner's entries).

**Tech Stack:** Next 15.5 App Router (async `cookies()` and
`searchParams`), Tailwind 4 tokens, dayjs with its `utc` and `timezone`
plugins (already set up in `src/lib/date.ts`), React Query's mutation cache,
Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`
(issue #133), "Decisions made in the brainstorm" (Home), "The plan of PRs"
item 2, "Settled after the builder check" (time zone, Home's recipe line).
Branch: `feat/ui-home`, cut from `origin/master` after the redesign base
PR (#135) merged. Mockup: `docs/superpowers/specs/2026-12-05-ui-redesign/dashboard-and-spending.png`, left phone.

### Departures and readings of the spec (my calls, revisitable)

- **The shopping card counts what is left to get:** open items no one has
  ticked, counted once per kind name (case-insensitive). The spec says
  "open item count"; ticked items are already in someone's basket, and the
  merged shopping line the parallel recipes session is building shows one
  line per kind, so this number matches what the list will show.
- **"The most recently added recipe"** reads as the recipe whose unticked
  item was added to the list most recently, not the newest recipe.
- **"Last month by the same day"** runs from the 1st of last month to the
  end of the same day number in the phone's zone, clamped to last month's
  length (31 March compares with 1 to 28 February).
- **The hero's currency chips are links** (`?currency=EUR`), not client
  state: no client JavaScript for the hero, and a refresh keeps the choice.
- **Latest entries are the three newest of all time**, not of this month,
  so Home is never empty on the 1st. Each links to its details page; the
  old action menu does not come along (edit and delete stay on the details
  page and the list).
- **`GET /api/transactions/totals` and `useTransactionTotals()` stay.**
  Home no longer calls them; removing an API route is a contract change
  that belongs in its own row, so it is parked, not deleted here.

## Global Constraints

- Tokens only: `bg-primary text-primary-foreground` (hero),
  `bg-card`, `bg-background`, `text-muted-foreground`,
  `bg-shopping text-shopping-foreground`, `text-income`, `text-rise`.
  No Tailwind palette colours (`gray-*`, `blue-*`, `green-*`), no
  `bg-white`.
- Category colours come from `categoryColor()`; text on them from
  `readableTextOn()` (`src/lib/colors.ts`). Every coloured mark has its
  name or letter beside it.
- Income amounts sit on white cards (`bg-card`), never on the grey ground:
  `#1A8A4A` on `#F4F5F7` is 4.03:1 and fails AA.
- Money: totals per currency, never added across currencies; shown with
  `formatMoney()`; nothing `Decimal` reaches a client component.
- Time zone: an unknown or missing zone is `UTC`. The `tz` cookie is
  untrusted input: it reaches only `Intl` and dayjs after
  `resolveTimeZone()` has checked it, never a query.
- Phone first, 390×844: touch targets at least 44px, the page ends above the
  bottom bar (the layout's spacer), desktop (`md` and up) must not break.
- Tests never render components; run `yarn build` and `yarn type-check`
  one after the other, never together.
- New and changed reads filter by `session.user.householdId`
  (`src/lib/queries/**` is a risk path).

## Review Focus

1. **The 1st of the month just after midnight, phone ahead of UTC** (Berlin,
   00:30 on 1 December is 23:30 UTC on 30 November): Home must show
   December. Task 1 tests it.
2. **The phone in a zone that changes clocks inside the month** (New York,
   1 November 2026): the month starts at 04:00 UTC, ends at 04:59:59.999
   UTC on 1 December. Task 1 tests both ends.
3. **Two currencies with spending, and a `?currency=` the household has no
   spending in** (or junk): chips for both, the default is the one with more expense entries (as built: amounts in two currencies don't compare),
   a bad value falls back to it. Task 2 tests it.
4. **Nothing spent this month yet, or no accounts at all:** the hero shows a
   zero in the household's main currency with a direction, not an empty
   bar; no accounts gives an "Add an account" tile. Task 2 tests the
   currency choice; Task 5 checks the empty states on the real app.
5. **Adding an expense from Home's "+"**: after the modal closes, the hero,
   bar and latest entries show it without a manual reload. Task 4 tests the
   refresh rule; Task 5 checks it on the real app.

---

### Task 1: The phone's time zone and its month bounds

**Files:**

- Create: `src/lib/time-zone.ts`
- Create: `src/lib/time-zone-server.ts`
- Create: `src/components/time-zone-sync.tsx`
- Modify: `src/app/layout.tsx` (render `<TimeZoneSync />` inside `<Providers>`)
- Modify: `src/lib/month.ts` (the header comment: the dashboard no longer uses server time; the report is still UTC until its PR)
- Test: `src/tests/lib/time-zone.test.ts`

**Interfaces:**

- Produces, in `src/lib/time-zone.ts` (no `next/*` imports, so Vitest loads it):
  - `TIME_ZONE_COOKIE = 'tz'`
  - `resolveTimeZone(raw: string | undefined | null): string`: the zone if
    `Intl.DateTimeFormat` accepts it, else `'UTC'`
  - `timeZoneCookie(zone: string): string`: `tz=<zone>; path=/; max-age=31536000; samesite=lax`
  - `readCookie(cookieHeader: string, name: string): string | undefined`
  - `interface ZonedRange { from: Date; to: Date; label: string }` (`to`
    is the last millisecond, matching the list's inclusive `lte`; `label`
    is the month's English name, "November")
  - `zonedMonth(now: Date, zone: string): ZonedRange`
  - `sameDayLastMonth(now: Date, zone: string): ZonedRange`
- Produces, in `src/lib/time-zone-server.ts`:
  `getRequestTimeZone(): Promise<string>`, which is
  `resolveTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value)`
- Produces `src/components/time-zone-sync.tsx` (`'use client'`, renders
  nothing): on mount, reads
  `Intl.DateTimeFormat().resolvedOptions().timeZone`; when
  `readCookie(document.cookie, 'tz')` differs, writes `timeZoneCookie()`
  and calls `router.refresh()` once, so the first visit re-renders in the
  phone's zone.

- [ ] **Step 1: Write the failing tests** in `src/tests/lib/time-zone.test.ts`

```ts
it('keeps a real zone and falls back to UTC otherwise', () => {
  expect(resolveTimeZone('Europe/Berlin')).toBe('Europe/Berlin');
  expect(resolveTimeZone('Mars/Base')).toBe('UTC');
  expect(resolveTimeZone('')).toBe('UTC');
  expect(resolveTimeZone(undefined)).toBe('UTC');
});
it('writes and reads the cookie', () => {
  expect(timeZoneCookie('Europe/Berlin')).toBe(
    'tz=Europe/Berlin; path=/; max-age=31536000; samesite=lax'
  );
  expect(readCookie('a=1; tz=Europe/Berlin; b=2', 'tz')).toBe('Europe/Berlin');
  expect(readCookie('xtz=1', 'tz')).toBeUndefined();
});
it("takes the month from the phone's zone, not UTC", () => {
  const now = new Date('2026-11-30T23:30:00.000Z'); // 00:30 on 1 Dec in Berlin
  expect(zonedMonth(now, 'Europe/Berlin')).toEqual({
    from: new Date('2026-11-30T23:00:00.000Z'),
    to: new Date('2026-12-31T22:59:59.999Z'),
    label: 'December',
  });
  expect(zonedMonth(now, 'UTC').label).toBe('November');
});
it('follows a clock change inside the month', () => {
  const now = new Date('2026-12-01T03:00:00.000Z'); // 22:00 on 30 Nov in New York
  expect(zonedMonth(now, 'America/New_York')).toEqual({
    from: new Date('2026-11-01T04:00:00.000Z'),
    to: new Date('2026-12-01T04:59:59.999Z'),
    label: 'November',
  });
});
it('compares with last month up to the same day, in the zone', () => {
  expect(
    sameDayLastMonth(new Date('2026-11-30T23:30:00.000Z'), 'Europe/Berlin')
  ).toEqual({
    from: new Date('2026-10-31T23:00:00.000Z'),
    to: new Date('2026-11-01T22:59:59.999Z'),
    label: 'November',
  });
});
it("clamps the day to last month's length and crosses the year", () => {
  expect(sameDayLastMonth(new Date('2026-03-31T10:00:00.000Z'), 'UTC')).toEqual(
    {
      from: new Date('2026-02-01T00:00:00.000Z'),
      to: new Date('2026-02-28T23:59:59.999Z'),
      label: 'February',
    }
  );
  expect(sameDayLastMonth(new Date('2027-01-15T12:00:00.000Z'), 'UTC')).toEqual(
    {
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-15T23:59:59.999Z'),
      label: 'December',
    }
  );
});
```

- [ ] **Step 2: Run it to see it fail**: `yarn vitest run src/tests/lib/time-zone.test.ts`, expected FAIL, module not found.
- [ ] **Step 3: Implement `src/lib/time-zone.ts`.** Read the zone's calendar date with `Intl.DateTimeFormat(…, { timeZone })` or `dayjs(now).tz(zone)`, then build each bound with `dayjs.tz('YYYY-MM-DD 00:00', zone)`; do not rely on `.tz().startOf('month')` (dayjs keeps the offset of `now`, so a month that crosses a clock change starts an hour off; the New York test catches it). Then `time-zone-server.ts`, `time-zone-sync.tsx` and the layout line.
- [ ] **Step 4: Run the test file, expected PASS (6 tests).**
- [ ] **Step 5: Commit** `feat(home): read the month in the phone's time zone`, staging the six paths by name.

### Task 2: Home's rules: hero currency, comparison, category bar, entry dates

**Files:**

- Create: `src/lib/home.ts`
- Modify: `src/lib/colors.ts` (add `categoryTile()`)
- Test: `src/tests/lib/home.test.ts`, `src/tests/lib/colors.test.ts` (one new case)

**Interfaces:**

- Consumes: `CurrencyCategoryTotals`, `CategoryTotal`, `TransactionTotals`
  (`src/lib/transactions/totals.ts`), `categoryColor()`,
  `readableTextOn()`, `formatMoney()`, `dayjs` from `src/lib/date.ts`.
- Produces, in `src/lib/home.ts`:
  - `spendingCurrencies(totals: CurrencyCategoryTotals[]): string[]`:
    currencies whose `expenses.total > 0`, the largest total first, then by
    code
  - `pickHeroCurrency(spending: string[], requested: string | undefined, fallback: string | undefined): string | null`:
    `requested` when it is in `spending`; else `spending[0]`; else
    `fallback` (the first of `getBalanceTotals()`); else `null`
  - `heroComparison(p: { thisMonth: number; lastMonth: number; lastLabel: string; currency: string }): { left: string; right: string | null }`
  - `interface BarSegment { key: string; label: string; color: string; percent: number }`
  - `categoryBarSegments(categories: CategoryTotal[]): BarSegment[]`:
    the categories with a total above zero, in the order given, `label`
    "No category" for `null`, `key` the category or `'none'`,
    `percent` to one decimal of their sum
  - `entryWhen(date: Date | string, now: Date, zone: string): string`:
    `'today'`, `'yesterday'`, else `'3 Dec'` (dayjs `'D MMM'` in the zone)
  - `isSuccessfulMutation(event: { type: string; action?: { type: string } }): boolean`:
    true for a mutation cache `updated` event whose action is `success`
- Produces, in `src/lib/colors.ts`:
  `categoryTile(category: string | null | undefined, type: TransactionType): { letter: string; background: string; foreground: '#000000' | '#FFFFFF' }`,
  the letter being the category's first letter upper-cased, `'?'` for none

- [ ] **Step 1: Write the failing tests** in `src/tests/lib/home.test.ts` (and the `categoryTile` case in `colors.test.ts`)

```ts
const month = (currency: string, expenses: number) => ({
  currency,
  net: -expenses,
  income: { total: 0, categories: [] },
  expenses: { total: expenses, categories: [] },
});
it('lists currencies with spending, the largest first', () => {
  expect(
    spendingCurrencies([month('USD', 40), month('EUR', 900), month('PLN', 0)])
  ).toEqual(['EUR', 'USD']);
});
it('shows the asked currency only when it has spending', () => {
  expect(pickHeroCurrency(['EUR', 'USD'], 'USD', 'EUR')).toBe('USD');
  expect(pickHeroCurrency(['EUR', 'USD'], 'GBP', 'EUR')).toBe('EUR');
  expect(pickHeroCurrency(['EUR', 'USD'], undefined, 'USD')).toBe('EUR');
  expect(pickHeroCurrency([], 'USD', 'PLN')).toBe('PLN');
  expect(pickHeroCurrency([], undefined, undefined)).toBeNull();
});
it('compares with last month by the same day', () => {
  expect(
    heroComparison({
      thisMonth: 1284.5,
      lastMonth: 1410.5,
      lastLabel: 'November',
      currency: 'EUR',
    })
  ).toEqual({ left: 'November by today: €1,410.50', right: '€126.00 under' });
  expect(
    heroComparison({
      thisMonth: 100.1,
      lastMonth: 100,
      lastLabel: 'November',
      currency: 'EUR',
    })
  ).toEqual({ left: 'November by today: €100.00', right: '€0.10 over' });
  expect(
    heroComparison({
      thisMonth: 50,
      lastMonth: 50,
      lastLabel: 'November',
      currency: 'EUR',
    }).right
  ).toBe('Same as November');
  expect(
    heroComparison({
      thisMonth: 50,
      lastMonth: 0,
      lastLabel: 'November',
      currency: 'EUR',
    })
  ).toEqual({ left: 'Nothing spent in November by today', right: null });
});
it('splits the bar by category, unnamed ones as "No category"', () => {
  expect(
    categoryBarSegments([
      { category: 'Food & Groceries', total: 75, count: 3 },
      { category: null, total: 25, count: 1 },
      { category: 'Other', total: 0, count: 1 },
    ])
  ).toEqual([
    {
      key: 'Food & Groceries',
      label: 'Food & Groceries',
      color: '#FF8A5B',
      percent: 75,
    },
    { key: 'none', label: 'No category', color: '#A9A3B8', percent: 25 },
  ]);
  expect(categoryBarSegments([])).toEqual([]);
});
it("dates an entry by the phone's day", () => {
  const now = new Date('2026-12-05T10:00:00.000Z');
  expect(entryWhen('2026-12-04T23:30:00.000Z', now, 'Europe/Berlin')).toBe(
    'today'
  );
  expect(entryWhen('2026-12-04T23:30:00.000Z', now, 'UTC')).toBe('yesterday');
  expect(entryWhen('2026-12-01T12:00:00.000Z', now, 'UTC')).toBe('1 Dec');
});
it('refreshes on a successful mutation only', () => {
  expect(
    isSuccessfulMutation({ type: 'updated', action: { type: 'success' } })
  ).toBe(true);
  expect(
    isSuccessfulMutation({ type: 'updated', action: { type: 'error' } })
  ).toBe(false);
  expect(isSuccessfulMutation({ type: 'added' })).toBe(false);
});
// colors.test.ts
it('gives a category tile its letter and readable text', () => {
  expect(categoryTile('Food & Groceries', 'EXPENSE')).toEqual({
    letter: 'F',
    background: '#FF8A5B',
    foreground: '#000000',
  });
  expect(categoryTile(null, 'EXPENSE').letter).toBe('?');
  expect(categoryTile('salary', 'INCOME').background).toBe('#1A8A4A');
  expect(categoryTile('salary', 'INCOME').letter).toBe('S');
});
```

The difference in `heroComparison()` is rounded to cents
(`Math.round(x * 100) / 100` of the absolute difference) before it is
compared with zero, so `100.1 - 100` is "€0.10", not "€0.0999…".

- [ ] **Step 2: Run both files, expected FAIL** (`home` missing, `categoryTile` not exported).
- [ ] **Step 3: Implement `src/lib/home.ts` and `categoryTile()`.**
- [ ] **Step 4: Run both files, expected PASS.**
- [ ] **Step 5: Commit** `feat(home): add the home screen's rules`.

### Task 3: The shopping card's read and its line

**Files:**

- Create: `src/lib/shopping/home-card.ts`
- Modify: `src/lib/queries/shopping.ts` (add `getShoppingCardRows()`)
- Test: `src/tests/lib/shopping/home-card.test.ts`, `src/tests/lib/queries/shopping.test.ts` (one new case)

**Interfaces:**

- Produces, in `src/lib/shopping/home-card.ts`:
  - `interface ShoppingCardRow { kindName: string; checked: boolean; createdAt: Date; recipe: { id: string; name: string } | null }`
  - `summarizeShoppingCard(rows: ShoppingCardRow[]): { count: number; line: string | null }`
- Produces, in `src/lib/queries/shopping.ts`:
  `getShoppingCardRows(householdId: string): Promise<ShoppingCardRow[]>`:
  one `db.shoppingListItem.findMany` with
  `where: { householdId, tripId: null }`,
  `select: { kind: { select: { name: true } }, checkedAt: true, createdAt: true, recipe: { select: { id: true, name: true } } }`,
  `orderBy: { createdAt: 'asc' }`, mapped to `ShoppingCardRow`
  (`checked: checkedAt !== null`). It does not touch
  `ShoppingListItemJson` or `shoppingListItemInclude`, which the parallel
  recipes session is changing.

Rules: only unticked rows count. `count` is the number of distinct kind
names among them, compared trimmed and lower-cased. The recipe is the one on
the newest unticked row that has a recipe; its line is
`<recipe> needs <names>` over that recipe's unticked kind names in the
order added. Without one, the line is `<names>` over the first open kinds.
`<names>`: one name "Beets"; two "Beets and dill" style "A and B"; more
"A, B and N more". No unticked row: `{ count: 0, line: null }`.

- [ ] **Step 1: Write the failing tests**

```ts
const row = (
  kindName: string,
  o: Partial<ShoppingCardRow> = {}
): ShoppingCardRow => ({
  kindName,
  checked: false,
  createdAt: new Date('2026-12-05T10:00:00Z'),
  recipe: null,
  ...o,
});
const borscht = { id: 'r1', name: 'Borscht' };
const curry = { id: 'r2', name: 'Curry' };
it("names the newest recipe's missing items", () => {
  expect(
    summarizeShoppingCard([
      row('Rice', {
        recipe: curry,
        createdAt: new Date('2026-12-04T10:00:00Z'),
      }),
      row('Beets', { recipe: borscht }),
      row('dill', { recipe: borscht }),
      row('Milk'),
    ])
  ).toEqual({ count: 4, line: 'Borscht needs Beets and dill' });
});
it('counts each kind once and skips ticked rows', () => {
  expect(
    summarizeShoppingCard([
      row('Milk'),
      row(' milk '),
      row('Bread', { checked: true }),
    ])
  ).toEqual({ count: 1, line: 'Milk' });
});
it('shortens a long line', () => {
  expect(
    summarizeShoppingCard([row('A'), row('B'), row('C'), row('D')]).line
  ).toBe('A, B and 2 more');
});
it('ignores a recipe whose rows are all ticked', () => {
  expect(
    summarizeShoppingCard([
      row('Beets', { recipe: borscht, checked: true }),
      row('Milk'),
      row('Eggs'),
    ])
  ).toEqual({ count: 2, line: 'Milk and Eggs' });
});
it('says nothing for an empty list', () => {
  expect(summarizeShoppingCard([])).toEqual({ count: 0, line: null });
});
// queries/shopping.test.ts
it("reads the household's open rows for the card", async () => {
  /* assert findMany where { householdId: 'h', tripId: null } and the mapping of checkedAt to checked */
});
```

- [ ] **Step 2: Run both files, expected FAIL.**
- [ ] **Step 3: Implement `summarizeShoppingCard()` and `getShoppingCardRows()`.**
- [ ] **Step 4: Run both files, expected PASS.**
- [ ] **Step 5: Commit** `feat(home): summarise the shopping list for home`.

### Task 4: The Home page

**Files:**

- Modify: `src/app/dashboard/page.tsx` (rewrite)
- Create: `src/components/home/home-hero.tsx`, `category-tile.tsx`, `currency-tiles.tsx`, `shopping-card.tsx`, `latest-entries.tsx`, `refresh-on-change.tsx`
- Delete: `src/components/dashboard/` (both widgets and `client-parts/`; nothing else imports them)

**Interfaces:**

- Consumes: everything Tasks 1–3 produce; `getCategoryTotals()`,
  `getTransactionTotals()`, `getBalanceTotals()`,
  `getAllTransactions({ householdId, limit: 3 })` (it already includes the
  author), `authorName()`.

The page (`searchParams: Promise<{ currency?: string }>`) keeps its
signed-out `redirect('/')`, reads the zone with `getRequestTimeZone()`,
then runs in one `Promise.all`: `getCategoryTotals` over
`zonedMonth()`, `getTransactionTotals` over `sameDayLastMonth()`,
`getBalanceTotals`, `getAllTransactions` (limit 3) and
`getShoppingCardRows`. Title metadata becomes "Home - Money Manager".

Layout, top to bottom, as in the mockup's left phone:

1. **Hero** (`home-hero.tsx`, server): `bg-primary text-primary-foreground`;
   "Spent in December", the hero currency's `expenses.total` in large
   condensed bold tabular figures; when `spendingCurrencies()` has two or
   more, chips linking to `?currency=<code>` (the current one marked with
   `aria-current`); the bar from `categoryBarSegments()` (flex segments
   with `width: percent%`, a 2px gap) and a legend of a square plus the
   name for each segment; the `heroComparison()` line, left and right.
   Nothing spent yet: a zero in the hero currency, no bar, and "Nothing
   spent yet this month. Tap + to log an expense." No hero currency at all
   (no accounts): the hero reads "Add an account to start" with a link to
   `/accounts/new`.
2. **Currency tiles** (`currency-tiles.tsx`): one `bg-card` tile per
   `getBalanceTotals()` entry, two to a row, "EUR · 3 accounts" (1 account
   singular) above the balance; each tile is a link to `/accounts` (the
   phone's only way there). No accounts: one tile "Add an account" linking
   to `/accounts/new`.
3. **Shopping card** (`shopping-card.tsx`): `bg-shopping
text-shopping-foreground`, a link to `/shopping`; "On the shopping
   list" with `count` large on the right, `line` below. Count 0: "The
   shopping list is empty" and "Add what you need on the Shopping tab".
4. **Latest entries** (`latest-entries.tsx`): a `bg-card` list headed
   "Latest" with an "All" link to `/transactions`; each row a link to
   `/transactions/<id>` with `category-tile.tsx` (the
   `categoryTile()` letter on its colour, 40px rounded square), the
   description (else the category, else "No description"),
   `<author>, <entryWhen()>` muted below, and the amount
   (`-€42.30` in `text-foreground`, income `+€2,400.00` in
   `text-income`). None yet: "No entries yet. Tap + to log the first one."
5. **`refresh-on-change.tsx`** (`'use client'`, renders nothing):
   subscribes to `useQueryClient().getMutationCache()` and calls
   `router.refresh()` for each event `isSuccessfulMutation()` accepts,
   and on `visibilitychange` to visible; unsubscribes on unmount.

Every link and chip is at least 44px tall on phones. No `gray-*` or other
palette class anywhere in the new files.

- [ ] **Step 1: Build the components and rewrite the page.**
- [ ] **Step 2: Delete `src/components/dashboard/`** and check nothing imports it: `command grep -rn "components/dashboard" src` prints nothing.
- [ ] **Step 3: Run `yarn lint`, `yarn format:check`, `yarn type-check` and `yarn test` in parallel;** then `yarn build` on its own. Every exit 0; record test files and counts.
- [ ] **Step 4: Commit** `feat(home): rebuild the dashboard as home`.

### Task 5: The real app, then the docs

**Files:**

- Modify: `CLAUDE.md` ("Shell and dashboard": the `/dashboard` bullet; "Data" if needed)
- Modify: `docs/parking-lot.md` (through the `parking-lot` skill: note that Home now uses the phone's zone, which settles the dashboard half of the two month-boundary rows; park the unused totals route and hook)

- [ ] **Step 1: Run the app on the phone:** `yarn build`, then `next start -p 3001` from a bash script that reads the database URLs out of `.env` itself, signed in with a minted `next-auth.session-token` cookie, headless Playwright at 390×844 against `nonprod` (re-run `yarn seed:nonprod` first so last month has entries).
- [ ] **Step 2: Check, with screenshots:**
  - with a `tz=Europe/Berlin` cookie, the hero names the current month and its total equals `/reports`' expenses for the month (both are `getCategoryTotals()` over the month; they differ only at the month's edges, where the report is still UTC);
  - the bar's legend names every category with spending; a `?currency=` the household has no spending in falls back to the default;
  - a currency tile and the shopping card lead to `/accounts` and `/shopping`;
  - adding an expense through "+" from Home updates the hero and the latest entries after the modal closes, without a reload; then delete it (smoke checks delete only what they add);
  - without the cookie, the first load sets `tz` and refreshes once (no refresh loop: the page settles after one).
- [ ] **Step 3: Stop the server with `TaskStop`;** move the screenshots out of `.playwright-mcp/` and delete that folder.
- [ ] **Step 4: Update `CLAUDE.md`** (the dashboard bullet now describes Home: its file, its queries, the `tz` cookie, `src/lib/time-zone.ts`, `src/lib/home.ts`, the refresh rule) and the parking lot; commit `docs(home): map the home screen`.
- [ ] **Step 5: Whole-branch review** (`task-reviewer-capable`, the queries as a risk path) and a `security-reviewer` pass in parallel (the `tz` cookie and `?currency=` are untrusted input), fix what they find, re-run the checks, then draft the PR text for Vlad.
