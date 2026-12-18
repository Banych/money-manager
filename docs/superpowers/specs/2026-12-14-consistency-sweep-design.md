# Consistency sweep (UI finishing pass, PR 5)

**Status: self-approved overnight**, after the spec review (Opus,
`task-reviewer-capable`: approved, five minors, folded in under
"Amendments after review" at the end) and the plan check. Drafted 2026-12-14
from `docs/superpowers/specs/2026-12-14-ui-finishing-pass.md`, section "5.
Consistency sweep (S)", with the owner's scope for this PR taking
precedence where the two differ. PRs 1–4 of that pass are merged.

Plan: `docs/superpowers/plans/2026-12-14-consistency-sweep.md`.

**No data shape change.** No migration, no column, no stored value
changes. One additive field on an API response (`addedById` on the list
item JSON, part 5) is the only contract change; it is read-only and comes
from a column the table already has (`ShoppingListItem.addedById`).

## 1. Display type: `font-display` and Spending's title

- New utility in `src/app/globals.css`:

  ```css
  @utility font-display {
    font-stretch: 75%;
    font-weight: 800;
  }
  ```

- Every hand-written `[font-stretch:75%]` becomes `font-display`, and the
  `font-extrabold` beside it goes (the utility sets the weight). There are
  **18 uses in 13 files**, and **every one is paired with
  `font-extrabold`** (800), so none keeps a different weight; none is left
  hand-written:
  - `src/components/ui/page-heading.tsx:18`
  - `src/components/shopping/shopping-hero.tsx:78`
  - `src/components/transactions/amount-hero.tsx:9`, `:23`
  - `src/components/spending/week-strip.tsx:142`
  - `src/components/home/currency-tiles.tsx:42`
  - `src/components/home/home-hero.tsx:64`
  - `src/components/home/shopping-card.tsx:25`
  - `src/components/reports/report-hero.tsx:70`
  - `src/components/accounts/account-summary.tsx:30`, `:39`
  - `src/components/transfers/transfer-details.tsx:84`, `:88`
  - `src/app/transactions/[id]/page.tsx:102`, `:144`, `:150`
  - `src/app/accounts/[id]/not-found.tsx:12`
  - `src/app/transfers/[id]/edit/page.tsx:43`
- Spending's title (`src/components/spending/spending-page-client.tsx:202`,
  today `<h1 className="text-3xl font-bold">Spending</h1>`) becomes
  `<PageHeading>Spending</PageHeading>`, as Accounts and the shopping tabs
  are. Same size (`text-3xl`, 36 px line), so `SpendingSkeleton`'s
  `h-9 w-40` title block still matches; no outline change.
- Gotcha recorded for the code map: `cn()` (tailwind-merge 3) reads
  `font-display` as a font-family class, so a later `font-<family>` class
  passed through `className` would drop it. No caller does.

## 2. Borderless cards

Drop the outer `border` (keep `divide-y`, the inner dividers) on:

| File                                                   | Element                |
| ------------------------------------------------------ | ---------------------- |
| `src/components/reports/trend-chart.tsx:20`            | the trend `<section>`  |
| `src/components/reports/category-list.tsx:42`          | the category `<ul>`    |
| `src/app/reports/page.tsx:149`                         | the income `<ul>`      |
| `src/app/shopping/prices/page.tsx:62`                  | each category's `<ul>` |
| `src/components/shopping/pending-trips.tsx:43`         | the receipts `<ul>`    |
| `src/components/shopping/shopping-page-client.tsx:144` | the rows `<ul>`        |
| `src/components/shopping/add-list-item-form.tsx:167`   | the add `<form>`       |

`divide-y` keeps its colour from the base layer's `* { border-border }`.
The banners in `shopping-page-client.tsx` (`:192`, `:210`, `:228`,
`border-shopping` / `border-destructive/40`) are notices, not cards: they
keep their border. The report chips' border (`reports/page.tsx:99`) is a
control and stays.

**Loading outline:** `ReportSkeleton` (`src/components/loading/page-skeletons.tsx`)
already draws its cards without a border (`Rows` and the trend `Block`), so
it needs no change. `e2e/loading-shapes.spec.ts` compares only the currency
chips' box and the hero's top edge on the report, both above the cards, so
the 2 px each card loses does not reach it; the spec is re-run, not edited.

## 3. Receipts and the shopping sub-pages' headings

| Where                                                      | Before                                                                                                                 | After                                                                                                            |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pending-trips.tsx:41` heading                             | "Receipts to enter", `text-sm font-semibold tracking-wide text-muted-foreground uppercase` (shown "RECEIPTS TO ENTER") | "Prices to add", `mb-2 text-sm font-bold` (the report's section heading style)                                   |
| `pending-trips.tsx:56` date                                | `formatShort()` → "04 Dec"                                                                                             | "4 Dec"                                                                                                          |
| `pending-trips.tsx:60-63` amount                           | `text-sm text-foreground`, "payment deleted"                                                                           | amount `text-sm font-semibold text-foreground`; without one "Payment deleted" in `text-sm text-muted-foreground` |
| `pending-trips.tsx:72-77` toggle                           | "Show all (10)", `text-sm text-muted-foreground`                                                                       | "Show all 10", `text-sm font-semibold text-link`; "Show fewer" unchanged                                         |
| `src/app/shopping/kinds/[id]/page.tsx:105`, `:144`, `:176` | the same uppercase class                                                                                               | `mb-2 text-sm font-bold` ("PLN · PER KG" now reads "PLN · per kg")                                               |
| `src/app/shopping/recipes/[id]/page.tsx:41`, `:70`         | the same uppercase class                                                                                               | `mb-2 text-sm font-bold`                                                                                         |

- `formatShort()` (`src/lib/date.ts:38`, today `dayjs(date).format('DD MMM')`)
  keeps its signature and builds `${day} ${SHORT_MONTHS[month]}` from the
  dayjs date, reusing `SHORT_MONTHS` (`src/lib/time-zone.ts:151`; that file
  imports nothing, so no cycle). Its five callers, all shopping, change with
  it: `pending-trips.tsx:56`, `finish-trip-dialog.tsx:335`,
  `receipt-line-row.tsx:110`, `kinds/[id]/page.tsx:123`,
  `products/[id]/page.tsx:64`. It still formats in the process's zone, as
  today (out of scope below).
- The toggle's text is a plain function,
  `pendingTripsToggle(showAll: boolean, count: number): string` in
  `src/lib/shopping/receipt-form.ts`.
- The heading is renamed, not only re-cased: the source spec calls it
  "Prices to add", which says what the user does there (a trip waits for its
  prices, not for a receipt). Doc comments naming "Receipts to enter"
  (`pending-trips.tsx:14`, `receipt-form.ts:88`,
  `src/app/api/shopping/trips/route.ts:14`,
  `src/lib/queries/shopping-trips.ts:239`) follow; comment-only edits.
- The products page's " · payment deleted" stays lower case: it sits
  mid-line in an already muted line.

## 4. Buttons in sentence case

| File                                                              | Before                       | After                                                           |
| ----------------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------- |
| `src/components/transactions/create-transaction-form.tsx:546-548` | "Add Income" / "Add Expense" | "Save income" / "Save expense" through `entrySubmitLabel(type)` |
| `create-transaction-form.tsx:406` (no account yet)                | "Create Account"             | "Create account"                                                |
| `src/components/transactions/edit-transaction-form.tsx:303`       | "Save Changes"               | "Save changes"                                                  |
| `src/components/accounts/add-account-form.tsx:218`                | "Create Account"             | "Create account"                                                |
| `src/components/accounts/edit-account-form.tsx:225`               | "Save Changes"               | "Save changes"                                                  |
| `src/components/transfers/edit-transfer-form.tsx:140`             | "Save"                       | "Save changes" (decision: every edit form says the same)        |
| `src/components/ui/intercepted-modal.tsx:60`                      | "Go Back"                    | "Go back"                                                       |

- `entrySubmitLabel(type: TransactionType): string` in
  `src/lib/transaction-entry.ts`: `'Save income'` for `INCOME`, else
  `'Save expense'`. The transfer form keeps "Move money".
- The comment at `create-transaction-form.tsx:527-529` ("so "Add" is
  reachable") says "Save".
- Searched every Title Case string in these seven files: the rest are
  placeholders ("e.g., Main Wallet, Chase Checking") and comments, not
  buttons. "Saving..." / "Creating..." keep their three dots (out of scope).

## 5. Shopping lines

Today `shopping-list-line.tsx:58-65` builds the line's small text inline
and the line delete dialog (`:256-271`) says "Delete all 2 Bananas
entries?" / "Each entry was added separately." / Cancel / "Delete 2".

- **Who added it.** `ShoppingListItemJson` gains `addedById: string`
  (`src/lib/queries/shopping.ts`, set from `row.addedById` in
  `toShoppingListItemJson()`); an offline preview row
  (`applyQueueToList()`, `src/lib/shopping/offline-queue.ts:462`) is the
  user's own, so it carries `addedById: user.id`. The name alone cannot say
  "partner": two people can share a first name, and `authorName()` keeps
  only the first word. Cost: one more field per row; a list cached before
  the deploy lacks it for up to the 15 s poll, and then shows "added by
  <you>" as today.
- **Line text:** `lineMeta(line: ShoppingListLine, userId: string): string | null`
  in `src/lib/shopping/list-view.ts`:

  | Line                        | Before            | After                    |
  | --------------------------- | ----------------- | ------------------------ |
  | ticked                      | none              | none (the chip says who) |
  | 2+ rows                     | "2 entries"       | "added 2 times"          |
  | 1 queued row                | "waiting to send" | "waiting to send"        |
  | 1 row, added by the partner | "added by Anna"   | "added by Anna"          |
  | 1 row, added by you         | "added by Vlad"   | none                     |

- **Delete question:** `deleteLineQuestion(line: ShoppingListLine): { title: string; description: string; action: string }`
  in `src/lib/shopping/line-actions.ts`:
  - title: "Remove Bananas from the list (added 2 times)?"
  - description: "They are on the list for Pancakes, Curry." with dishes,
    else "Each was added separately."
  - action: "Remove"; the cancel reads "Keep", as the app's other delete
    confirms do.
- **Finish trip bar** (`shopping-page-client.tsx:413-416`): "3 items →"
  becomes "3 items" followed by a lucide `ChevronRight` (`aria-hidden`,
  `size-5`). Its accessible name drops the arrow ("Finish trip 3 items");
  `e2e/shopping.spec.ts:161` matches `/^Finish trip/` and still finds it.
- **Disabled add button** (`add-list-item-form.tsx:189-193`): today the
  `Button` base's `disabled:opacity-50` over cobalt. Adds
  `disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100`.
  While a send is pending the button is disabled too, so its spinner shows
  in grey; accepted.
- The ▾ breakdown (`lineEntries()`) keeps "Added by Vlad" for every row:
  there it tells rows apart, which is its job.

## 6. The detail pages' back link

`BackLink` (`src/components/back-link.tsx`) callers today:

| File                                                   | `label`    | `href`          | `back` |
| ------------------------------------------------------ | ---------- | --------------- | ------ |
| `src/app/transactions/[id]/page.tsx:78`, `:96`, `:128` | "Back"     | `/transactions` | yes    |
| `src/app/transfers/[id]/edit/page.tsx:37`              | "Back"     | `/transactions` | yes    |
| `src/app/accounts/[id]/page.tsx:104`                   | "Accounts" | `/accounts`     | no     |
| `src/app/accounts/[id]/not-found.tsx:7`                | "Accounts" | `/accounts`     | no     |

The shopping sub-pages' "← Prices" / "← Recipes" are plain `Link`s with a
fixed name and are not changed.

**Rule** (`src/lib/nav.ts`, pure, tested):

- `backLinkPlace(href: string): string`: the `DESKTOP_LINKS` label whose
  `href` equals it (`/transactions` → "Spending", `/accounts` →
  "Accounts", `/dashboard` → "Home", `/shopping` → "Shopping",
  `/reports` → "Report"), else "Back".
- `backLinkLabel(href: string, canGoBack: boolean): string`: "Back" when
  `canGoBack`, else `backLinkPlace(href)`.

`BackLink` drops its `label` prop (every label is now derived; the
accounts callers' "Accounts" is what `backLinkPlace('/accounts')` gives).

**Hydration.** `browserCanGoBack()` reads `window`, which the server render
cannot see. `BackLink` reads it through `useSyncExternalStore` with a
no-op subscribe, `getSnapshot = () => back && browserCanGoBack()` and
`getServerSnapshot = () => false`:

- Server render and hydration use `false`, so both print the place
  ("← Spending"); React then re-reads the browser and re-renders with
  "← Back" when there is a page to return to. No mismatch error.
- A client-side mount (the usual way in: tapping an entry in Spending)
  reads the browser at once: no flip.
- Cost: on a full load with history behind it (a reload in the middle of a
  visit), the label flips from "Spending" to "Back" once, after hydration.
  Before hydration the link is a plain `<a href="/transactions">`, so the
  name it shows always matches where a tap goes.

Rejected: always naming the place (the transaction page is also opened from
Home, an account and the report; "← Spending" that returns to an account
would lie); a `useEffect` + `useState` (flips on every client-side mount
too).

## Tests whose wording changes

- Vitest: none of the changed strings is asserted today. New tests are
  listed per task in the plan; fixtures typed `ShoppingListItemJson` gain
  `addedById`.
- E2E (cannot run here; the owner runs them): `e2e/date-picker.spec.ts:69`
  `'Save Changes'` → `'Save changes'`. Re-run without edits:
  `shopping.spec.ts`, `loading-shapes.spec.ts`, `pages.spec.ts`,
  `dialog.spec.ts`, `accounts.spec.ts`, `loading-feedback.spec.ts`.

## Out of scope

- The kind, product and recipe pages' own lists (`rounded-lg border
bg-card`, `kinds/[id]/page.tsx:108`, `:151`; `products/[id]/page.tsx:52`;
  `recipes/[id]/page.tsx:44`): not in the owner's list; a later sweep.
- `formatShort()`'s zone: it formats in the process's zone (the server's
  on server pages, UTC on Vercel). A receipt at 00:30 Warsaw time shows the
  day before on the kind and product pages. Unchanged here; a fix takes the
  request's zone as `formatDateTime()` does.
- "Saving..." / "Creating..." with three dots instead of "…".
- The page titles (`getTransactionPageTitle()`), changed in PR 2.

## Amendments after review (2026-12-14, overnight)

These override anything above that says otherwise.

1. **The back link flips after in-app navigation too.** Next pushes the
   new history entry during the commit, after the new page's `BackLink`
   read its snapshot, so React re-reads it and re-renders: a page reached
   by a tap (the installed app opening on `/dashboard`, then an entry)
   shows "← Spending" for about a frame, then "← Back". The label is
   right by the time it can be tapped. Accepted; the browser check
   covers a tap from Home as well as a reload.
2. **`formatShort` and hydration (out of scope, parked).** `pending-trips.tsx`
   and `receipt-line-row.tsx` are client components rendered on the
   server too, and `formatShort` formats in the process's zone: near
   midnight the server and the phone can print different days (React
   error 418). This predates the PR; it goes to the parking lot, not
   here.
3. **A Vitest assertion this PR changes.** `src/tests/lib/queries/shopping.test.ts`
   ("sends dates as ISO strings…", about line 179) compares the whole
   `toShoppingListItemJson()` output with `toEqual`; it gains
   `addedById: 'user-1'`.
4. **The line delete dialog's action is the red fill** (`Remove`), with
   `Keep` as the cancel, as the app's other delete confirms (CLAUDE.md,
   "Confirms"). The row's trash button keeps its name `Delete <name>`
   (`e2e/shopping.spec.ts` finds it by that).
5. **CLAUDE.md**: the sentence naming `PageHeading`'s users adds Spending.

## Amendment (2026-12-18)

The parked `formatShort()` zone (amendment 2 and "Out of scope") is
fixed on the receipt-page branch: `formatShort()` takes the request's
zone, and every shopping page passes it down. The receipt page's own
leftovers from this sweep are fixed there too.
