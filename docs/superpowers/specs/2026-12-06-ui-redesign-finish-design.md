# UI redesign: finishing pass

Date: 2026-12-06. Follows `2026-12-05-ui-redesign-design.md` (the redesign
spec) and the design review of `master` at `8ca882a` run the same day.
Status: draft for Vlad's review.

## Intent

The redesign's screen PRs are merged, but a design review of every screen
(46 screenshots, 390×844, light and dark, `nonprod` seed data, two
reviewers against the spec and mockups) found screens the plan never
covered and a few defects that mislead about money. The family trial
starts around 2026-12-09; these are the screens the family reaches from
the redesigned ones, so an old-looking page or a wrong figure there reads
as a broken app. This pass finishes the look, fixes what misleads, and
deletes the old components the new pages replace.

## Goals

1. No figure on any page is wrong or badly signed.
2. Accounts in every currency the family holds (EUR, PLN, UAH, USD) can be
   created and edited without losing their currency.
3. The account page and the transaction page look like the rest of the
   redesign, in light and dark, and the old components behind them are
   gone.
4. Every shopping page shares the tab row (where the spec put one), one
   heading style and the aisle colours.
5. No React error in the browser console on any page.

## Non-goals

- The balance check (redesign item 7): its own spec, it needs a migration.
- Desktop layouts, the landing and sign-in pages, the add and edit
  transaction forms: the redesign spec keeps them at tokens only.
- Removing the account statistics API (`/api/accounts/[id]/statistics`)
  once nothing calls it: an API removal is its own change (parking lot, as
  for `/api/transactions/totals`).
- Deleting the leftover "Zz smoke …" kinds on `nonprod`: data, not code.
  The app cannot delete a kind; done by hand when Vlad agrees.

## Anti-goals

The redesign spec's anti-goals hold: logging gets no slower, colour never
carries meaning alone, amounts in different currencies are never added,
text on a data colour passes WCAG AA. In addition: an account's currency
never changes as a side effect of saving its other fields.

## Constraints

- Tokens only, never Tailwind palette colours; primary-coloured text is
  `text-link`; data colours are inline styles with `readableTextOn()`.
- Every rule a screen applies is a plain function in `src/lib/` with
  tests (Vitest cannot render components).
- Money leaves the server through `toJsonMoney()` / `moneyToNumber()`;
  totals are computed in `Decimal`, per currency; days and months are the
  phone's zone (`getRequestTimeZone()`).
- New queries go in `src/lib/queries/` (a risk path: a security review),
  filtered by `session.user.householdId`.
- No schema change and no migration anywhere in this pass. PR A changes
  one API contract: `PUT /api/accounts/[id]` refuses a currency change on
  an account with entries (409).

## Approaches

1. **One PR for everything.** One review, but it mixes a money fix with
   two page rebuilds and a shopping sweep; the urgent fixes wait for the
   slowest part. Rejected.
2. **Fixes only, leave the old pages.** Fastest, but the account and
   transaction pages stay a different app, and the "+-100%" figure lives
   in a component that should be deleted anyway. Rejected.
3. **Three PRs, most urgent first** (picked, Vlad 2026-12-06: "write down
   the spec and then there will be plan per pr"): A, account fixes; B,
   the two detail pages and the money screens' polish; C, shopping
   consistency. Each merges on its own; B and C do not depend on each
   other.

## PR A: account fixes

1. **The trend figure.** `account-overview.tsx:103` prints a hard-coded
   "+" before a percentage that can be negative ("+-100.0% this month"),
   and the statistics route reports 100% whenever last month's net was
   zero. Until PR B deletes the component: the sign comes from the number
   (one signed-percentage function, tested), and no percentage shows when
   last month had no entries.
2. **Currencies.** `supportedCurrencies` (`src/constants/accounts.ts`)
   gains PLN and UAH, so the add form can create them. `currencySymbols`
   stays as it is: amounts keep showing "PLN 5,210.01" and "UAH 19,014.70"
   (my call: "zł" and "₴" go after the number in those locales, and
   `formatMoney()` puts a symbol in front; revisitable).
3. **Editing keeps the currency** (Vlad, 2026-12-06: form and server).
   The edit form always offers the account's own currency, even one not
   on the list, so the field is never blank. Once the account has an entry,
   the form shows the currency as fixed text, and `PUT
/api/accounts/[id]` answers 409 to a `currency` that differs from the
   stored one while the account has any transaction (a same-currency value
   is accepted, so a form that sends it unchanged still saves). An account
   with no entries can still change currency. Why: changing it relabels
   every past entry (1,000 UAH of groceries would read as €1,000 on Home
   and in the report) and breaks the rule that a transaction moves only
   between accounts of one currency. The check runs inside the update's
   `db.$transaction`, after the account lock. That alone does not stop a concurrent entry
   (the lock does not conflict with an insert's foreign-key lock), so the
   two ways of adding an entry, `POST /api/transactions` and a trip that
   logs its expense, take the same account lock before inserting (found by
   the PR A plan, 2026-12-06). Route tests
   with a `db` mock, as in `accounts.route.test.ts`; a security review
   (an API route).
4. **The hydration error.** React error 418 (server text differs from the
   client's) fires on `/transactions/[id]`, `/transactions/[id]/edit`
   and `/transactions/new` under `next start`. Cause unknown (likely a
   date formatted in the server's zone, or a `localStorage` read during
   render); found first, then fixed where it starts. The fix must hold
   with the browser in another zone than the server (Playwright
   `timezoneId`).

Done when: an account in each of EUR, PLN, UAH, USD can be created and
renamed with its currency unchanged; no page shows a "+-" figure; those
three pages load with no page error in light and dark.

## PR B: detail pages and money polish

### The account page (`/accounts/[id]`)

Same frame as the Accounts list: grey ground, white cards, condensed
heading. Top to bottom (my calls, revisitable on Vlad's look):

- "← Accounts" back link.
- A card with the account's tile (`accountTile()`), its name, type and
  currency; the balance large (condensed, like the heroes); its 30-day
  line, wider than the list's, from the same `dailyBalances()` data;
  "Last entry …" from `lastEntryLabel()`.
- This month in the phone's zone: money in and money out for this account,
  in its currency, computed in `Decimal` on the server. No percentage.
- The account's entries grouped by day as on Spending (`EntryRow`, day
  headers with the day's total for this account), newest first, with a
  "Show more" when there are more. The data comes from the existing
  account transactions route or a query beside `getAccountsOverview()`;
  the builder picks, keeping each day's total from the server.
- Actions at the bottom: Edit account (primary), Delete account (keeps its
  409 flow for a non-zero balance, destructive style as elsewhere).
- Server-rendered from the session like the Accounts list; it mounts
  `RefreshOnChange` so an entry added in the "+" modal shows on return.

Deleted with it: `account-overview.tsx`, `account-insights.ts`,
`recent-transactions.tsx`, `account-actions.tsx` (if nothing else uses
it), `transaction-list-item.tsx`, and `useAccountStatistics` once nothing
calls it. The statistics route itself is parked (non-goals).

### The transaction page (`/transactions/[id]`)

- "← Back" link (it is reached from Spending, Home and the account page).
- A card: the category tile (`categoryColor()`, letter and name), the
  description as the title, the amount large, signed and coloured as
  `EntryRow` does (income green).
- A card of facts, one row each: date and time in the phone's zone,
  account (its tile and name, linking to the account page), category,
  logged by (`authorName()`).
- Edit (primary) and Delete (destructive, keeps its confirm).
- The not-found state uses the same frame, not a shadcn card.
- It stays current after an edit in the edit modal: it mounts
  `RefreshOnChange` as Home and the account page do, or keeps the client
  cache it reads today; the builder picks. (My call: a stale page after
  `router.back()` is the trap Home hit on 2026-12-06.)

### Money polish

- **Minus sign:** every negative amount shows a true minus (U+2212):
  `formatMoney()` itself uses it for negative numbers (balances, "Left",
  toasts), and the callers that glue a sign on (`EntryRow`, the day
  totals in `spending.ts`) go through one signed-amount helper beside it
  that uses the same character. Tests that assert a hyphen change with it.
  CSV output is unchanged (it does not use `formatMoney()`). (My call,
  from the builder check.)
- **Home currency tiles:** a long amount ("UAH 19,014.70") never wraps;
  the figure shrinks a step when it would.
- **Accounts list names:** wrap to two lines instead of truncating to
  "Savings (s…".
- **Account forms:** `/accounts/new` loses its raised card and right-aligned
  buttons and matches `/accounts/[id]/edit` (flat page, its Cancel and Save row).

Done when: both pages match the frame in light and dark at 390×844 with
no page errors; the deleted components have no imports left; the polish
items show on the screenshots.

## PR C: shopping consistency

1. **Tabs** on `/shopping/recipes` and `/shopping/prices`, as on the list
   and Receipts (the redesign spec: "Recipes, Prices and Receipts become
   tabs"). The row is the same on all four pages, counts included: the
   tab row reads the counts from the existing list and trips hooks itself
   instead of taking them as props (my call, so the row does not change
   width between tabs). Sub-pages (a recipe, a kind, a product, a receipt)
   keep a back link.
2. **The tab row fits or shows it scrolls:** with "List · 27" and
   "Receipts (10)" the fourth tab runs off a 390px screen. The builder
   picks between tighter pills and a fade at the scrolling edge.
3. **One heading:** every shopping page's title uses the condensed heading
   of the list and Receipts (one shared component or class, used by the
   Accounts list too).
4. **Prices:** each aisle section has its colour dot (`aisleColor()`), and
   the section for kinds without one is named "Other items", as on the
   list. The kind page shows its aisle's colour.
5. **Add to list:** the ingredient name sits on its own line above the
   amount and unit, never truncated; the checkboxes use the cobalt accent
   (or the list's round tick); an ingredient with no amount shows no unit.
6. **Receipt back link** reads "← Receipts" and goes to `/shopping/trips`.
7. **Recipe form:** one input style for every field; the ingredient
   placeholder fits ("Ingredient").
8. **Product page:** the tags field has a visible "Tags" label.

Done when: the four tabs are reachable from each of the four pages; every
shopping screenshot shows the same heading; the items above show in light
and dark.

## Checks for every PR

- `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test` (in
  parallel), then `yarn build` on its own, with counts.
- Screenshots of the touched pages at 390×844, light and dark, against
  `next start` with a minted session; no page errors.
- A whole-branch `task-reviewer-capable` review; PR B also gets a
  `security-reviewer` pass if it adds a query or a route.
- Vlad's look on his phone before merge.

## Left to the builder

- Exact sizes and spacing within the redesign's look.
- How many entries the account page shows before "Show more".
- Whether the shrinking tile amount is a font step or a container query.

## My calls (for Vlad to check)

- PLN and UAH keep showing their codes, not "zł" and "₴".
- The account page drops the old stat boxes (average transaction, monthly
  trend) and the percentage entirely.
- The statistics API stays until a separate removal.
- The order A, then B and C in either order.
