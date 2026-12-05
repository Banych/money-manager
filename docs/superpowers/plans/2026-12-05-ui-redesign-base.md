# UI redesign, base PR: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the whole app the redesign's look (cobalt, Archivo, the
category and aisle colours) and the four-tab bottom bar, without changing
any screen's layout yet.

**Architecture:** The look lives in `src/app/globals.css` tokens, which the
shadcn components already read; colours that code needs (category tiles,
aisle headers) live in one constants file with lookup and contrast helpers
in `src/lib/`. Navigation data and its active-tab rule move out of the two
nav components into `src/lib/nav.ts`, so they can be tested.

**Tech Stack:** Next 15 App Router, Tailwind 4 (`@theme inline`), shadcn/ui,
`next/font/google`, Vitest (node environment, `src/tests/**/*.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`
(issue #133). Branch: `feat/ui-base`, cut from `docs/ui-redesign-spec` so
the spec and this plan ship in the same PR.

### Departures from the spec (my calls, revisitable)

- **The shared pieces move into the screen PRs that first use them.** The
  hero, category bar and category tile go with Home; the day-group header
  with Spending; the rows/tiles switch with Shopping. Built here, they would
  ship with no screen using them and no way to check them on a phone.
- **Dark mode is defined here but switched on in the last screen PR.** About
  130 hard-coded greys (`text-gray-900` and others) stay on screens that
  are not redone yet. Under a dark theme they would put black text on a dark
  ground. So the dark tokens are written now under the existing `.dark`
  class, which nothing sets. The last screen PR (Shopping, after
  the parallel recipes work merges) switches the variant to the media query
  once a test proves no hard-coded grey is left.

## Global Constraints

- Colours, verbatim from the spec: primary cobalt `#1F3BD9`, ground
  `#F4F5F7`, cards white, ink black, muted text `#6B6F7A`, shopping
  accent `#FFD43B`, income green `#1A8A4A`, "more than last month" orange
  `#C2410C`.
- Category colours: Food & Groceries `#FF8A5B`, Transportation `#22B8CF`,
  Entertainment `#FFC93C`, Bills & Utilities `#8E7CFF`, Shopping
  `#FF5C8A`, Healthcare `#2BB673`, Education `#A3C93A`, Other and any
  unknown `#A9A3B8`; every income category `#1A8A4A`.
- Aisle colours: Fruit & veg `#2BB673`, Meat & fish `#FF5C8A`, Dairy &
  eggs `#3BA7FF`, Bakery `#FFC93C`, Pantry `#FF8A5B`, Frozen `#22B8CF`,
  Drinks `#8E7CFF`, Household `#A3C93A`, Other and any unknown
  `#A9A3B8`.
- Text on any of these colours meets WCAG AA (contrast at least 4.5).
- Phone touch targets stay at least 44px; the bar keeps its safe-area inset
  and the page spacer.
- Tests never render components (Vitest cannot load `.tsx` JSX), so rules
  are plain functions in `src/lib/`.
- Run `yarn build` and `yarn type-check` one after the other, never
  together (TS6053 from `.next/types`).
- A new worktree needs `ln -s ../../../node_modules node_modules` from its
  root before any `yarn` script runs, and `yarn prisma generate` if `tsc`
  complains about generated types.

## Review Focus

1. **Accounts on a phone.** With the Accounts tab gone, `/accounts` must
   still be one tap from Home. The current accounts widget links to it
   (`server-accounts-widget.tsx:162`); Task 5 checks it on the real app.
2. **A category the colour table doesn't know** (a free-text category, or
   an income category passed with the expense type): it gets the fallback
   grey or the income green, never `undefined`. Task 1 tests both.
3. **An aisle name typed with different case or spaces** (`" dairy &
eggs"`): it still gets its colour. Task 1 tests it.
4. **A route that only starts with a tab's path** (`/transactionsx`, or
   `/shopping/recipes/1` under Shopping): the active-tab rule matches whole
   path segments. Task 3 tests both.
5. **The installed app's colours.** The icon, the browser bar and the
   manifest must all show the new cobalt. `src/tests/app/manifest.test.ts`
   keeps passing, and Task 5 checks the icon at `/icon/192`.

---

### Task 1: Category and aisle colours, with a contrast helper

**Files:**

- Create: `src/constants/colors.ts`
- Create: `src/lib/colors.ts`
- Test: `src/tests/lib/colors.test.ts`

**Interfaces:**

- Produces:

  - in `src/constants/colors.ts`:
    - `EXPENSE_CATEGORY_COLORS: Record<string, string>`, keyed by the exact
      `DEFAULT_CATEGORIES.EXPENSE` names
    - `INCOME_COLOR = '#1A8A4A'`
    - `FALLBACK_COLOR = '#A9A3B8'`
    - `AISLE_COLORS: Record<string, string>`, keyed by the lower-case
      seeded aisle names
  - in `src/lib/colors.ts`:
    - `categoryColor(category: string | null | undefined, type: TransactionType): string`
    - `aisleColor(name: string | null | undefined): string`
    - `contrastRatio(a: string, b: string): number`, using WCAG 2.1
      relative luminance on `#RRGGBB`
    - `readableTextOn(background: string): '#000000' | '#FFFFFF'`, which
      returns whichever of the two gives the higher contrast

- [ ] **Step 1: Write the failing tests** in `src/tests/lib/colors.test.ts`

```ts
it('colours each default expense category', () => {
  for (const name of DEFAULT_CATEGORIES.EXPENSE)
    expect(EXPENSE_CATEGORY_COLORS[name]).toMatch(/^#[0-9A-F]{6}$/);
  expect(categoryColor('Food & Groceries', 'EXPENSE')).toBe('#FF8A5B');
  expect(categoryColor('Bills & Utilities', 'EXPENSE')).toBe('#8E7CFF');
});
it('gives income categories the income green', () => {
  expect(categoryColor('Salary', 'INCOME')).toBe('#1A8A4A');
  expect(categoryColor('Food & Groceries', 'INCOME')).toBe('#1A8A4A');
});
it('falls back to grey for unknown or missing expense categories', () => {
  expect(categoryColor('Pets', 'EXPENSE')).toBe('#A9A3B8');
  expect(categoryColor(null, 'EXPENSE')).toBe('#A9A3B8');
});
it('matches aisle names regardless of case and spaces', () => {
  expect(aisleColor(' dairy & eggs ')).toBe('#3BA7FF');
  expect(aisleColor('Fruit & veg')).toBe('#2BB673');
  expect(aisleColor('Snacks')).toBe('#A9A3B8');
  expect(aisleColor(undefined)).toBe('#A9A3B8');
});
it('computes WCAG contrast', () => {
  expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
});
it('picks readable text for every palette colour', () => {
  expect(readableTextOn('#FFC93C')).toBe('#000000');
  expect(readableTextOn('#1F3BD9')).toBe('#FFFFFF');
  const all = [
    ...Object.values(EXPENSE_CATEGORY_COLORS),
    ...Object.values(AISLE_COLORS),
    INCOME_COLOR,
    FALLBACK_COLOR,
    '#1F3BD9',
  ];
  for (const c of all)
    expect(contrastRatio(c, readableTextOn(c))).toBeGreaterThanOrEqual(4.5);
});
```

- [ ] **Step 2: Run them and see them fail.** `yarn test src/tests/lib/colors.test.ts`.
      Expected: FAIL, the modules cannot be resolved.
- [ ] **Step 3: Write the two files** with the Global Constraints' values.
      `categoryColor` returns `INCOME_COLOR` for `'INCOME'` whatever the
      name. `aisleColor` trims and lower-cases the name before the lookup.
      `TransactionType` comes from `@/generated/prisma`, as
      `src/constants/categories.ts` imports it.
- [ ] **Step 4: Run them and see them pass.** Same command. Expected:
      6 passed.
- [ ] **Step 5: Commit.** `git add` the three files by name, then
      `git commit -m "feat(ui): add category and aisle colours"`.

### Task 2: Tokens, font and the app's colour

**Files:**

- Modify: `src/app/globals.css` (`:root`, `.dark`, `@theme inline`)
- Modify: `src/app/layout.tsx` (fonts, `<body>` class)
- Modify: `src/lib/app-icon.ts` (`APP_ICON_BACKGROUND` and its comment)
- Modify: `src/app/manifest.ts` (`background_color`)
- Test: `src/tests/app/manifest.test.ts` (existing; extend it)

**Interfaces:**

- Produces:

  - Tailwind colour utilities for the existing shadcn names with the new
    values
  - three new names: `shopping` (`bg-shopping`, `text-shopping`),
    `income` and `rise`
  - `font-sans` = Archivo, with `font-stretch` usable (the width axis is
    loaded)

- [ ] **Step 1: Extend the manifest test.** Assert that `theme_color` is
      `'#1F3BD9'` and `background_color` is `'#F4F5F7'`.
- [ ] **Step 2: Run it and see it fail.** `yarn test src/tests/app/manifest.test.ts`.
      Expected: FAIL on both values.
- [ ] **Step 3: Change the values.** Set `APP_ICON_BACKGROUND = '#1F3BD9'`;
      its comment becomes "the redesign's cobalt". Set the manifest's
      `background_color` to `'#F4F5F7'`.
- [ ] **Step 4: Run it and see it pass.** Same command.
- [ ] **Step 5: Set the light tokens in `:root`** (hex is fine; Tailwind 4
      takes any colour):
  - `--background #F4F5F7`, `--foreground #000000`
  - `--card` and `--popover #FFFFFF`, and their foregrounds `#000000`
  - `--primary #1F3BD9`, `--primary-foreground #FFFFFF`
  - `--secondary`, `--muted` and `--accent #ECEEF2`
  - `--muted-foreground #6B6F7A`, `--border` and `--input #E3E5EA`,
    `--ring #1F3BD9`, `--radius 0.75rem`
  - new: `--shopping #FFD43B`, `--shopping-foreground #000000`,
    `--income #1A8A4A`, `--rise #C2410C`
- [ ] **Step 6: Set the dark tokens in `.dark`** (nothing sets this class
      yet):
  - `--background #111318`, `--foreground #F4F5F7`
  - `--card` and `--popover #1B1E26`, and their foregrounds `#F4F5F7`
  - `--primary #4C66F0`, `--primary-foreground #FFFFFF`
  - `--secondary`, `--muted` and `--accent #262A34`
  - `--muted-foreground #9AA0AD`, `--border` and `--input #2C303B`,
    `--ring #4C66F0`
  - `--shopping` unchanged, `--income #3FBF74`, `--rise #F08A4B`
- [ ] **Step 7: Map the new names in `@theme inline`.** Add
      `--color-shopping`, `--color-shopping-foreground`, `--color-income`
      and `--color-rise`, and set `--font-sans: var(--font-archivo)`. Drop
      `--font-mono` only if nothing uses `font-mono`; check with
      `command grep -rn font-mono src`.
- [ ] **Step 8: Load Archivo and drop Geist.** In `layout.tsx`, replace both
      Geist fonts with
      `Archivo({ variable: '--font-archivo', subsets: ['latin', 'latin-ext'], axes: ['wdth'] })`.
      The body class becomes `${archivo.variable} font-sans antialiased`. In
      `globals.css` `@layer base`, give `body` `font-variant-numeric: tabular-nums`.
- [ ] **Step 9: Verify, and commit.**
  - Run `yarn type-check`, then `yarn build`, one after the other.
    Expected: both exit 0.
  - `git commit -m "feat(ui): add the redesign's tokens and font"`

### Task 3: Four-tab bottom bar and navigation rules

**Files:**

- Create: `src/lib/nav.ts`
- Test: `src/tests/lib/nav.test.ts`
- Modify: `src/components/mobile-nav.tsx`, `src/components/navigation.tsx`

**Interfaces:**

- Produces:

  - `MOBILE_TABS`: `/dashboard` "Home", `/transactions` "Spending",
    `/shopping` "Shopping", `/reports` "Report", in that order
  - `DESKTOP_LINKS`: `/dashboard` "Home", `/accounts` "Accounts",
    `/transactions` "Spending", `/shopping` "Shopping", `/reports`
    "Report"
  - both typed `readonly { href: string; label: string }[]`
  - `isActivePath(pathname: string, href: string): boolean`

- [ ] **Step 1: Write the failing tests**

```ts
it('lists the four phone tabs in order', () => {
  expect(MOBILE_TABS.map((t) => t.label)).toEqual([
    'Home',
    'Spending',
    'Shopping',
    'Report',
  ]);
});
it('keeps Accounts on desktop', () => {
  expect(DESKTOP_LINKS.map((t) => t.href)).toContain('/accounts');
});
it('matches Home only exactly', () => {
  expect(isActivePath('/dashboard', '/dashboard')).toBe(true);
  expect(isActivePath('/dashboard/x', '/dashboard')).toBe(false);
});
it('matches sections by whole path segments', () => {
  expect(isActivePath('/transactions', '/transactions')).toBe(true);
  expect(isActivePath('/transactions/abc/edit', '/transactions')).toBe(true);
  expect(isActivePath('/transactionsx', '/transactions')).toBe(false);
  expect(isActivePath('/shopping/recipes/1', '/shopping')).toBe(true);
  expect(isActivePath('/accounts', '/transactions')).toBe(false);
});
```

- [ ] **Step 2: Run them and see them fail.** `yarn test src/tests/lib/nav.test.ts`.
      Expected: FAIL, the module cannot be resolved.
- [ ] **Step 3: Write `src/lib/nav.ts`.** A path is active when it equals
      `href`, or, for any href other than `/dashboard`, when it starts with
      `href + '/'`.
- [ ] **Step 4: Run them and see them pass.** Same command. Expected:
      4 passed.
- [ ] **Step 5: Rebuild `mobile-nav.tsx` from `MOBILE_TABS`.**
  - Grid: `grid-cols-5` (four tabs plus the "+").
  - Icons, matched by href in the component: `LayoutDashboard`,
    `Receipt`, `ShoppingCart`, `ChartPie`.
  - Active tab `text-primary`, others `text-muted-foreground`.
  - Bar `bg-card/95`, and the "+" a 48px `rounded-2xl bg-primary`.
  - Each link gets
    `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`
    (this fixes the parked missing-focus-style item).
  - The "+" keeps `aria-label="Add transaction"` and `/transactions/new`.
  - The spacer and the safe-area padding stay.
- [ ] **Step 6: Rebuild the links in `navigation.tsx` from `DESKTOP_LINKS`**
      with `isActivePath`.
  - The repeated `cn(...)` blocks collapse into one map.
  - Replace every `text-gray-*`/`bg-gray-*`/`bg-white` with
    `text-foreground`, `text-muted-foreground`, `bg-accent` and
    `bg-card/80`.
  - The loading text becomes `text-muted-foreground`.
- [ ] **Step 7: Verify, and commit.**
  - `yarn lint`. Expected: exit 0.
  - `git commit -m "feat(ui): move to four phone tabs"`

### Task 4: Drop the gradients from the landing, sign-in and dashboard pages

**Files:**

- Modify: `src/app/page.tsx`, `src/app/auth/signin/page.tsx`,
  `src/app/dashboard/page.tsx`

- [ ] **Step 1: Replace the colours in the three files.**
  - `bg-gradient-to-br from-blue-50 to-purple-50` (and any other
    gradient): `bg-background`
  - `text-gray-900`: `text-foreground`
  - `text-gray-500/600/700`: `text-muted-foreground`
  - `bg-blue-600` and its hover: `bg-primary` and `hover:bg-primary/90`
  - `text-blue-600`: `text-primary`
  - Anything else in these files that names a Tailwind palette colour gets
    the closest token. Layouts stay as they are.
- [ ] **Step 2: Check none is left.**
      `command grep -nE "gradient|(text|bg|from|to)-(gray|blue|purple)-" src/app/page.tsx src/app/auth/signin/page.tsx src/app/dashboard/page.tsx`.
      Expected: no output.
- [ ] **Step 3: Commit.** `git commit -m "style(ui): put the entry pages on the new tokens"`

### Task 5: Verify on the real app, then the docs

- [ ] **Step 1: Run the checks.**
  - In parallel: `yarn lint`, `yarn format:check`, `yarn type-check`,
    `yarn test`.
  - Then `yarn build` on its own.
  - Record each one's counts and exit code.
- [ ] **Step 2: Check the real app.**
  - Run `yarn dev` on localhost:3000 against `nonprod` (run
    `yarn seed:nonprod` first if the seed rows are gone).
  - Sign in through a session cookie minted with `encode` from
    `next-auth/jwt` (CLAUDE.md, "Smoke-test writes").
  - Take a screenshot at 390×844 of `/dashboard`, `/transactions`,
    `/shopping`, `/reports` and `/accounts`.
  - Check that:
    - the bar shows four tabs and the "+";
    - Home's accounts widget opens `/accounts`;
    - Archivo is the font;
    - the gradients are gone;
    - `/icon/192` is cobalt.
  - Then Vlad checks it on both phones before merge.
- [ ] **Step 3: Update the docs, and commit.**
  - In the project `CLAUDE.md` "Shell and dashboard":
    - the bottom bar now has four tabs, Accounts is reached from Home, and
      the desktop bar keeps all five;
    - nav data and `isActivePath` live in `src/lib/nav.ts`;
    - colours live in `src/constants/colors.ts` and `src/lib/colors.ts`;
    - the font is Archivo;
    - dark tokens exist but are switched on only by the last screen PR
      (Shopping).
  - Replace the Installing paragraph's icon colour note.
  - Mark the bottom-bar focus item in `docs/parking-lot.md` as done here.
  - `git commit -m "docs: record the redesign base"`
