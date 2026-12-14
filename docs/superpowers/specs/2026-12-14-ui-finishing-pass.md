# UI finishing pass: proposals (2026-12-14)

**Status:** proposals for Vlad's review. Nothing is built. Written overnight
(night 20261214-100631-821dae8f) from the parking-lot item of 2026-12-07 ("a
proper UI/UX finishing pass … put the new designs in a proper artifact for
Vlad to review, then implement them"). Not self-approved: each PR below
starts only after Vlad picks, drops or reorders it. The same proposals with
before-and-after mockups: https://claude.ai/artifact/LeZce9FfovGc4nHpc9Khxh
(private).

## How this was made

- Screenshots: every main screen at the Pixel 7 viewport (412 × 915), light
  and dark, on `master` at `3fed4e5` against `nonprod`'s seed data (Home,
  Spending, Accounts, an account, an entry, Add, Report, Shopping, Recipes,
  Prices, Receipts; 44 files, kept only in the night's scratch folder).
- Three read-only reviews (Opus), one lens each: visual design and
  consistency (frontend-design, design-critique), phone UX and copy
  (ux-copy, design-critique), accessibility (accessibility-review,
  web-design-guidelines; its rule list could not be fetched overnight, so
  that skill ran from memory). Each grounded its points in the screenshots
  and in `file:line`.
- Spot-checked in code before writing this: the Report's next-month arrow
  is always on (`src/lib/month.ts:95`, `hasNext: y < 9999 || m < 11`);
  Home says "over" for "more than last month by today" (`src/lib/home.ts:62`)
  while Report says "Over by" for spending minus income
  (`src/lib/report.ts:93`); focus rings are half-alpha (`ring-ring/50` in
  `ui/button.tsx`, `ui/input.tsx`); the active bottom tab differs by colour
  only (`mobile-nav.tsx:65`); the Spending search field's `bg-transparent`
  does not cancel `dark:bg-input/30` (`filter-chips.tsx:78`,
  `ui/input.tsx:11`); `BackButton` is always announced "Close modal" and is
  32 px (`back-button.tsx:24,27`); `formatShort` prints "04 Dec"
  (`src/lib/date.ts:39`); every list line says "added by …", the viewer's
  own included, on an unticked one-row line already sent
  (`shopping-list-line.tsx:59-65`; a line of several rows says "N entries"
  instead).
- Contrast ratios below are the accessibility reviewer's, computed from the
  tokens in `src/app/globals.css`; not re-measured.

## Proposed PRs, in suggested order

Sizes: S under an hour, M about half a day.

### 1. Numbers that read right (S)

- **Home hero comparison:** "€196.16 over" → "€196.16 more than Nov" /
  "€X less than Nov" (`heroComparison` in `src/lib/home.ts`). The left side
  stays "November by today: €174.28".
- **Report hero footer:** "Over by €370.44" reads as an overspend warning
  when no income was logged in that currency (a household paid in PLN or UAH
  sees it every month). With income above zero: "Spent €X more than came in"
  / "€X left"; with no income in the currency: show the income figure only
  (`heroFooter` in `src/lib/report.ts`).
- **Report next-month arrow:** stop at the month in progress
  (`parseMonth` already has `now` and the zone); keep the slot's width so
  the title stays centred. Today a tap lands on an empty future month.
- **Home shopping card:** title "Still to buy" for its count (23 unticked
  kinds), plus "· 4 in baskets" when anything is ticked; the list's own
  "4 of 27" counts lines, and the two numbers side by side look like a sync
  bug (`src/lib/shopping/home-card.ts`).
- **Account page:** "Money in €0.00" in the income green → plain
  `text-foreground` for a zero.

### 2. The add form joins the redesign (M)

The most used screen still looks like the app before the redesign
(`src/app/transactions/new/page.tsx`, `create-transaction-form.tsx`).

- Title through `PageHeading`, following the toggle: "New expense",
  "New income", "Move money"; drop the subtitle "Record a new transaction"
  and the "Transaction Type" label (the toggle explains itself).
- The amount as the form's hero: large condensed figure
  (`text-5xl font-extrabold`, width 75 %), currency symbol before it, no
  border; `inputMode="decimal"` and `parseAmountInput()` unchanged.
- Labels in sentence case: "Account", "Note", "Category"; "optional" as a
  muted suffix, not "(Optional)" in the label. Placeholder for the note:
  "What was it? e.g. Lidl".
- The date button shows "14 Dec 2026", as the entry page does, not ISO.
  This is the shared `DateTimePicker` (`date-time-picker.tsx:116`), so
  every date field changes with it: Spending's From/To and both transfer
  forms too.
- Same treatment for "Edit Transaction", "Add Account", "Edit Account".
- `BackButton`: `aria-label` only when it has no visible text, and "Back"
  rather than "Close modal"; 44 px when it is icon-only.
- **Your call:** with no remembered account on a device, preselect the
  household's most recently used account instead of "Select an account".
  The one proposal here that touches the server (a read for that hint);
  how to build it is not worked out.

Risk: `e2e/date-picker.spec.ts` and the dialog test find fields and
buttons by name; update their locators, not their checks.

### 3. Accessibility basics (S)

- **Focus rings:** full-strength `ring-ring` with a 2 px offset instead of
  `ring-ring/50` (2.56:1 light, 1.82:1 dark today) in `ui/button`, `input`,
  `textarea`, `select`, `badge`, `calendar` and the base `outline` rule;
  the dialog close button `focus:` → `focus-visible:`, without `opacity-70`.
- **Bottom tabs:** the active tab gets a pill behind its icon
  (`bg-primary/12`, dark `bg-link/20`) and a semibold label; today the
  colours differ by 1.56:1 in light and 1.02:1 in dark.
- **Spending search:** a `focus-within` outline on the pill, and
  `dark:bg-transparent` on the field (the visible box-in-a-box in dark).
- **Rows/Tiles:** the selected option as `bg-foreground text-background`,
  the app's other "selected" style (today 1.06:1 against the ground).
- **Profile avatar:** a 44 px trigger named "Account menu, <name>"; the
  avatar stays 32 px inside it.
- **Reduced motion:** one `prefers-reduced-motion` rule in `globals.css`
  and an instant scroll in Spending's day jump when it is set.
- **Shopping tiles:** `min-h-24` instead of `h-24`, so large system text
  is not clipped.

### 4. Quieter delete buttons (S)

- Entry and account pages: "Delete Transaction" / "Delete Account" (solid
  red, full width, right under Edit; in dark the brightest thing on the
  screen) → ghost buttons in the destructive colour, sentence case ("Delete
  entry", "Delete account"), below a gap. Transfers already say "Delete
  transfer".
- Confirm dialog for an entry: "Delete this €23.40 expense?" / "It comes off
  Cash's balance. This can't be undone." / "Keep" · "Delete".
  (Built 2026-12-14 with an accurate second line instead: "Cash's balance
  goes back up by €23.40" for an expense, "goes down" for income; deleting
  an expense gives the money back, so "comes off" was wrong.)
- **Your call:** Edit stays the primary button on the entry page (UX
  reviewer) or becomes outline so no page has two loud buttons (visual
  reviewer). On the account page "Move money" stays the one strong action.

### 5. Consistency sweep (S)

- Spending's title through `PageHeading` like Accounts and the shopping
  tabs; a `font-display` utility (`font-stretch: 75%; font-weight: 800`) in
  `globals.css` for the 15 hand-written `[font-stretch:75%]` uses.
- Borderless cards everywhere, as the redesign spec says: drop the outer
  `border` in `pending-trips.tsx`, `shopping-page-client.tsx`,
  `add-list-item-form.tsx`, `trend-chart.tsx`, `category-list.tsx`,
  `reports/page.tsx`, `shopping/prices/page.tsx` (inner dividers stay).
- Receipts: heading "Prices to add" in sentence case (no uppercase
  tracking; the same for the kind and recipe pages' headings);
  `formatShort` → `D MMM` ("4 Dec"; five callers, all shopping);
  "Payment deleted" muted; amounts semibold; "Show all 10" (today "Show
  all (10)", `pending-trips.tsx:77`) as a link.
- Buttons in sentence case: the submit button "Save expense" / "Save
  income" (`create-transaction-form.tsx:518-519`), the edit form's "Save
  changes". The page titles themselves (`getTransactionPageTitle()` in
  `src/lib/utils.ts`) change in PR 2.
- Shopping lines: "added by …" only when it is the partner; "2 entries" →
  "added 2 times" (and its delete question "Remove Bananas from the list
  (added 2 times)?"); the Finish trip bar's "→" → a chevron icon; the
  disabled add button in muted grey rather than faded cobalt.
- Detail pages' back link: name the fallback place ("Spending") when there
  is no history to go back to.

### 6. More on screen on a phone (M)

- **Spending week strip:** on a week with nothing spent, a compact strip
  (header and "Nothing yet this week", arrows kept, no empty bars); today
  the first entry starts about two thirds down the page on Mondays.
- **Accounts:** the 30-day line moves to the row's second line, so the name
  gets the full width (the parked row of 2026-12-13, "Hryvnia card (se…").
- **Home balance tiles:** top-aligned labels; with an odd count the last
  tile spans both columns.
- **Shopping:** the add card's empty bottom padding trimmed; Rows/Tiles as
  two 44 px icon toggles in the first aisle heading's row; two more lines
  above the fold.
- **Empty week days:** a thin baseline for a past day with nothing spent,
  so "nothing" and "not yet" differ.

## Needs your call before any PR

- **Form field borders to 3:1** (`--input` light `#7d828d`, dark `#646a78`):
  fixes WCAG 1.4.11 but changes how every form looks against the redesign's
  soft style.
- **`tabular-nums` only on figures**, not on all body text: the reviews saw
  odd gaps in running text ("€17 4.28", and gaps after "t" that may be the
  headless capture's font rendering). Look on the Pixel first.
- **Shopping hero inset** (`rounded-3xl` with the page gutter, like Home):
  consistent, but the inset moves where the block passes under the top
  bar, which the thin bar's IntersectionObserver watches
  (`shopping-hero.tsx:41-46`); check entering and leaving shop mode.
- **Category colours on the dark hero** (1.45–2.0:1): a dark track behind
  the bar and ringed legend dots; and whether the legend should carry
  screen-reader amounts.
- **Six-month chart:** a stub for months with nothing, so it reads as six
  months.
- **The "+" on Shopping** sits under the Finish trip bar; the UX review
  suggests keeping the list's own add obvious and lifting the bar 8 px.

## Tests these proposals change

Expectations to rewrite with the change, never to drop:

- PR 1: `src/tests/lib/home.test.ts:57,65` (`'€126.00 under'`,
  `'€0.10 over'`) and `src/tests/lib/report.test.ts:100` (`'Over by
€61.20'`, the no-income case PR 1 changes).
- PR 2: `e2e/date-picker.spec.ts:44` finds the day button by an ISO date;
  `e2e/loading-shapes.spec.ts` checks
  the edit form's outline against the page, so
  `src/components/loading/page-skeletons.tsx` changes with the form; the
  amount keeps its "Amount" label (`loading-shapes.spec.ts:79`,
  `dialog.spec.ts:22`).
- PR 5: "Save changes" still matches `date-picker.spec.ts:67`'s
  "Save Changes" (`getByRole` names match without case by default; not
  run). The report's outline in `page-skeletons.tsx` follows its cards
  losing their border (`loading-shapes.spec.ts`).
- PR 6: `e2e/accounts.spec.ts:15-31` reads the line under the account name
  and checks it fits on one line; moving the 30-day line there changes what
  it reads.

## Not proposed

New features (the reviews were told not to). Anything that changes data,
routes or the API; the one server read, PR 2's account preselect, is a
"your call" and would be designed before it is built.
