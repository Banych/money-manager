# UI redesign: a look of its own, screens that say something

Date: 2026-12-05. Status: draft for Vlad's approval. Milestone: Family M2
(trial), by Vlad's decision of 2026-12-05.

## Why

Both partners find the app flat and grey, and it tells them nothing when
they open it: today the theme is shadcn's stock neutral (no accent colour),
screens hard-code Tailwind greys (`text-gray-*`, about 130 uses), a
blue-to-purple gradient sits behind some pages, and the dashboard is a
greeting, two widgets and a "Quick Actions" card that repeats the bottom
bar's "+". The trial's success test needs both partners to log every week;
an app that answers "where is our money going?" at a glance is part of
earning that habit.

## Goals

1. One visual identity across the app: cobalt hero blocks, bold condensed
   numbers, and a colour per spending category and per shopping aisle that
   follows the item everywhere.
2. Each main screen answers its question on first sight, on a phone:
   - Home: how much went out this month (against last month by the same
     day), balances per currency, what is on the shopping list.
   - Spending: how this week went, then the entries by day.
   - Shopping: what is left to get and who has what in their basket.
   - Report: this month by category against last month, and the
     six-month trend.
   - Accounts: balances per currency, and whether each still matches the
     bank app.
3. Dark mode that follows the phone's setting.

## Non-goals

- No new analytics beyond what the screens above show; no budgets, goals,
  illustrations or onboarding.
- The add and edit transaction forms, recipes, prices, receipts, sign-in
  and landing pages get the new tokens (colours, font, dark mode) from the
  base PR only, no layout rework.
- Desktop layouts are not redesigned; they inherit the tokens and must not
  break.

## Anti-goals (a failure even if it ships)

- Logging an expense gets slower: the "+" stays one tap from every screen
  and the add form keeps its phone tuning.
- Colour carries meaning alone: every coloured mark has a text label or
  name next to it (category tiles keep their letter and name).
- Amounts in different currencies are added together anywhere (household
  rule: totals per currency, never converted).
- Text on a category or aisle colour that fails WCAG AA contrast.

## Decisions made in the brainstorm (Vlad, 2026-12-05)

Screenshots of the mockups he picked from are in
`docs/superpowers/specs/2026-12-05-ui-redesign/`. Figures in them are made
up; layout and colour are the reference, not pixel values.

- **Look:** option B "Ledger" (crisp and bold: a cobalt hero block, big
  condensed numbers, white rounded cards on a light grey ground, a yellow
  shopping accent) with option C's per-category colours.
- **Dark mode:** follows the phone (`prefers-color-scheme`).
- **Home** (`dashboard-and-spending.png`, left): the cobalt hero with this
  month's spending, a bar split by category colour with a legend, and a
  line comparing with last month by the same day; tiles with the balance
  total per currency; the yellow shopping card (open item count plus one
  line about a recipe's needs); the latest entries with category tiles and
  the author.
- **Spending** (formerly Transactions): entries grouped by day, each day
  with its total, filters as chips at the top (option 1), **plus** the week
  strip from option 2 on top: one bar per day of the week, stacked by
  category colour; tapping a day jumps to its group; swiping goes to the
  previous week.
- **Shopping** (`shopping.png`):
  - Shop mode: option 2's cobalt hero with progress ("4 of 10", your
    basket and the partner's as two segments) that shrinks to a thin bar
    when the list scrolls; the list keeps option 1's aisle grouping; a
    "Finish trip" button stays at the bottom.
  - A switch between rows (option 1) and tiles (option 3) for showing the
    items, in both modes.
  - Home mode (not shopping): the aisle list as option 1 or the tiles of
    option 3, through the same switch, without the hero.
- **Report** (`report.png`): option 1, the month at a glance (the hero
  for the chosen month with arrows, income and what is left; categories
  ranked with their change against last month, each linking to the
  matching Spending list as today), **with** option 2's six-month trend
  below it.
- **Accounts** (`accounts.png`): option 1, grouped by currency with a
  total per currency, each account with a colour, a 30-day balance line
  and its last entry date, **plus** option 3's balance check: when each
  account was last confirmed to match the bank app, and a "Matches bank?"
  action.
- **Approach:** a shared base first, then one PR per screen (below).

## Approaches considered

1. **One big redesign PR.** Nothing changes until all of it lands; a
   long-lived branch collides with the recipes work in the same files; too
   large to review well. Rejected.
2. **Reskin first, layouts later.** A quick visible win, but every screen
   is opened twice. Rejected.
3. **Shared base, then one PR per screen.** **Picked:** each PR is
   reviewable and finished when it lands; for a while some screens are new
   and some old, which the shared tokens make tolerable.

## Constraints

- Next 15 App Router, Tailwind 4 (`globals.css` `@theme inline` over CSS
  variables), shadcn/ui "new-york" components in `src/components/ui/`,
  lucide icons. Build on these; no new UI framework.
- Vitest cannot render components: every rule a screen applies (grouping
  by day, week strip bars, which currency the hero shows, shop-mode
  detection, progress counts, category and aisle colour lookup, change
  against last month, balance-check staleness) is a plain function in
  `src/lib/` with tests, as the recipe and shopping screens already do.
- Money leaves the server through `toJsonMoney()` / `moneyToNumber()`
  and is shown with `formatMoney()`; any new total (same-day last month,
  per-day, six-month series) is computed in `Decimal` server-side and per
  currency.
- New queries go in `src/lib/queries/` (a risk path: reviewed as such) and
  filter by `session.user.householdId`.
- Phone first: touch targets 44px, the bottom bar's safe-area inset, the
  toaster above the bar. The shopping list's offline queue and 15-second
  refresh must keep working under both row and tile views.
- Every PR gets the verify trio (`yarn validate` parts, `yarn test`,
  `yarn build`) and a check on both phones before merge.

## The plan of PRs

Each is its own branch from `master`, merged after the one before it.
Order revised 2026-12-05 (Vlad): the recipes work in a parallel session
rewrites the shopping list's components and `list-view.ts`, so Shopping
moves after that work merges, and dark mode is switched on last, once no
hard-coded grey is left anywhere (shopping included). The order is now
1 Base, 2 Home, 3 Spending, 5 Report, 6 Accounts list, 4 Shopping (with the
dark-mode switch), 7 Balance check; the numbers below are names, not the
order.
Revised again 2026-12-06 (Vlad): the recipes work merged, so Shopping went
next, without the dark-mode switch: 182 palette colours were left in 42
files, most outside shopping. The order is now 1, 2, 3, 4 Shopping,
5 Report, 6 Accounts list, then a final PR that clears the remaining
hard-coded colours and switches dark mode on (the media query and
`themeColor` per scheme); 7 Balance check needs its own spec and a
production migration first.
As built, 2026-12-06: the final PR switched dark mode to the media query
and set `themeColor` per scheme (the dark ground `#111318` in dark).
Cobalt text on the dark card was 3.5:1, so primary-coloured text became a
`link` token (`#8597FF` in dark); the cobalt fill keeps white text.

1. **Base.** (As built, 2026-12-05: the shared pieces below go into the
   screen PR that first uses them, and dark mode's switch to the media query
   and `themeColor` per scheme go into the last screen PR; see the base
   plan, `docs/superpowers/plans/2026-12-05-ui-redesign-base.md`.)
   - Tokens in `globals.css` for light and dark: primary cobalt
     `#1F3BD9`, ground `#F4F5F7`, cards white, ink black, muted text
     `#6B6F7A`, shopping accent `#FFD43B`, income green `#1A8A4A`, a
     "more than last month" orange `#C2410C`. Dark values are the
     builder's, keeping the cobalt hero recognisable.
   - Dark mode switched from the `.dark` class variant to the media query
     (or a class set from it before paint), and `themeColor` per scheme.
   - Archivo (variable, with its width axis) through `next/font`, replacing
     Geist; tabular figures for amounts.
   - Category colours (`src/constants/`, beside `DEFAULT_CATEGORIES`):
     Food & Groceries `#FF8A5B`, Transportation `#22B8CF`, Entertainment
     `#FFC93C`, Bills & Utilities `#8E7CFF`, Shopping `#FF5C8A`,
     Healthcare `#2BB673`, Education `#A3C93A`, Other and any unknown
     category `#A9A3B8`; income categories share the income green.
     Aisle colours by name for the nine seeded aisles (Fruit & veg
     `#2BB673`, Meat & fish `#FF5C8A`, Dairy & eggs `#3BA7FF`, Bakery
     `#FFC93C`, Pantry `#FF8A5B`, Frozen `#22B8CF`, Drinks `#8E7CFF`,
     Household `#A3C93A`, Other `#A9A3B8`), grey for any other. A helper
     picks black or white text for each colour by contrast.
   - The bottom bar becomes four tabs (Home, Spending, Shopping, Report)
     plus the "+"; Accounts is reached from Home's currency tiles. The
     desktop top bar keeps an Accounts link. Visible keyboard focus on the
     bar's links (a parked item, fixed here).
   - Shared pieces: the hero block (with a collapsed state), the category
     bar with legend, the category tile, the day-group header, the
     rows/tiles switch.
   - The blue-to-purple page gradients and hard-coded greys go in the
     files this PR touches; the rest go with each screen's PR.
2. **Home.** As decided above; the Quick Actions card goes. The hero shows
   one currency: the one with the most spending this month, with chips to
   switch when more than one currency has spending (my call, revisitable).
   (As built, 2026-12-06: "most spending" is the most expense entries, not
   the largest total, since amounts in two currencies don't compare: UAH
   572.90 outranked €338.04 on `nonprod`. Report's chips follow the same
   rule, `spendingCurrencies()` in `src/lib/home.ts`.)
   The comparison is last month's spending up to the same day of the
   month. Three latest entries.
3. **Spending.** As decided. Day totals per currency (a day with two
   currencies shows two). The week strip shows expenses of the currency
   chosen like Home's; weeks run Monday to Sunday. Today's filters become
   chips.
4. **Shopping.** As decided. Shop mode is on while the signed-in user has
   at least one tick not yet on a trip (that is when "Finish trip" has
   something to log). "N of M" counts open items ticked by either partner
   out of all open items. The hero has no shop name (a shop is chosen only
   when finishing). The rows/tiles choice is remembered per device in
   `localStorage`. Partner's ticks show in a collapsed "Partner's basket"
   section. Recipes, Prices and Receipts become tabs at the top of the
   page.
5. **Report.** As decided; the currency chips sit above the hero. The
   six-month trend is expenses by category for the chosen currency, the
   chosen month and the five before it; tapping a month goes to it.
6. **Accounts list.** Grouped by currency with totals; account colour
   derived from its id over a fixed palette (no schema change); the 30-day
   line from the existing statistics API (`useAccountStatistics`) or a
   batched query if one request per account is too slow; the last entry
   date.
7. **Balance check.** A data-shape change (when an account was last
   confirmed, and by whom), so it gets **its own short spec and migration**
   before code, per the repository's rules. Intent: "Matches bank?"
   records the confirmation; "No" offers adding the missing entry or
   correcting the balance (the existing edit). An account unchecked for
   more than 7 days is flagged (my call).

## Settled after the builder check

- **Time zone (Vlad):** each phone's own zone decides "today", a day, a week
  and a month, for every new view **and** the Report, which moves off its
  UTC months so its numbers match Home and Spending. The browser's zone
  (`Intl.DateTimeFormat().resolvedOptions().timeZone`) reaches server
  renders and API calls (a cookie or a parameter: builder's choice), and
  grouping by local day happens in Postgres (`AT TIME ZONE`). An unknown
  or missing zone falls back to UTC. Two phones in different zones may see
  different day splits; accepted. This touches the Report's
  `parseMonth()` and `reportListHref()` dates: they go in the Report PR,
  with the links still landing on lists whose sum equals the row.
- **Spending scope (Vlad):** the list stays all time and paged, as today.
  Day totals and the week strip come from their own grouped queries in the
  database (my call), never from the rows loaded so far, so a day split
  across two pages still shows its full total. Swiping the strip to an
  earlier week, or tapping one of its days, loads the list down to that
  date. The strip and day totals follow the active filter chips (my call).
- **Report comparison (my call):** the month in progress compares with
  last month up to the same day, like Home; a past month compares with the
  whole month before it. "new" means nothing in that category last time.
- **Receipts tab (my call):** lists only trips still waiting for prices
  (`getPendingTrips()`), with their count on the tab; a history of all
  trips is out of scope.
- **Partner's ticks (my call):** outside shop mode they stay in place in
  their aisle (struck through with the partner's name, or a greyed tile);
  in shop mode they move into a collapsed "Partner's basket" section.
- **Home's recipe line (my call):** unticked list items carrying the
  `recipeId` of the most recently added recipe, up to two names; without
  any, the line names the first two open items.

## Left to the builder

- Exact sizes, spacing, radii and dark-mode values within the look of the
  screenshots.
- The scroll mechanics of the shrinking hero and the week strip's swipe.
- Empty states for each screen (no entries this month, an empty list, a
  single currency), worded as directions, not mood.
- Whether the Spending week strip and Home share one week component.
