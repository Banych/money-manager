# Browser checks owed

Signed-in checks that sessions on the phone could not run (no `.env`, no
browser). Run them on CachyOS: `yarn dev`, `localhost:3000` (the only local
port Google sign-in accepts), signed in with Google, `.env` pointing at
`nonprod`. Tick a box when it passes; when a section is done, mark its line in
`docs/family-plan.md` and delete the section here. A failure becomes a bug
fix, not a tick. A check that passed on Android or desktop needs no
separate iPhone run (`docs/decisions/2026-12-04-no-separate-iphone-pass.md`).

## Setup

- [ ] Main checkout on an up-to-date `master` (all three PRs are merged), then
      `yarn install` and `yarn dev`.
- [ ] Signed in. If `.env` was pointed at another database since the last
      sign-in, sign out and back in first (`CLAUDE.md`, the token trap).
- [ ] Smoke-test data: two EUR accounts and one USD account, named
      `Smoke …` so they are easy to find and delete.

## Issue 2: fake and dead UI removed (PR #87, merged)

- [ ] `/dashboard`: only the accounts widget and the expenses & income
      widget; no mock widgets, no buttons that do nothing, no trend arrow.
- [ ] An account page (`/accounts/[id]`): every control works.
- [ ] Avatar menu: name and email label, both CSV downloads, sign out; no
      "View Reports", "Account Settings" or `/profile` link.
- [ ] Sign-in page (signed out): no "Coming Soon" on working features, no
      "share with family", no footer citing terms or a privacy policy.

## Issue 3: dates and dashboard totals (PR #88, merged)

Override the browser timezone in DevTools (Sensors → Location → timezone).

- [ ] UTC+2 (`Europe/Kyiv`): add an expense at "now". It is accepted; after a
      reload the list and the edit form show the same wall-clock time.
- [ ] UTC−5 (`America/New_York`): the same.
- [ ] With more than 20 transactions this month, add one: the monthly income
      and expenses change by exactly its amount.
- [ ] Accounts in two currencies: one balance total per currency, and one
      Income/Expenses/Net row per currency; nothing adds EUR to USD.

## Issue 4: edit traps and error pages (PR #89, merged)

- [ ] Edit a transaction with a description and a category: clear the
      description, pick "No category", save, reload. Both are empty; nothing
      shows "Other".
- [ ] Edit one in a `Smoke` EUR account: the Account list offers only EUR
      accounts (no USD). Move it to the other EUR account and save: the
      transaction shows the new account, and both accounts' balances, on
      their pages and on the dashboard, changed by its amount without a
      reload.
- [ ] Edit a transaction and set its date an hour ahead: the form refuses it.
- [ ] Error page: add a temporary `throw new Error('smoke')` at the top of
      `src/app/dashboard/page.tsx`, open `/dashboard`. The app's "Something
      went wrong" page shows (not Next's), with "Try again" and "Go to
      dashboard". Remove the throw, press "Try again": the dashboard loads.
      Check with `git status` that the throw is gone.

## Issue 6: sign-in allowlist (PR #101, merged 2026-12-02)

Shipped before the household migration (PR #94), so that `prod` refuses
unlisted Google accounts before the migration's "exactly one `User` row"
check. Needs `ALLOWED_EMAILS` in Vercel (Production, Preview, Development)
before it deploys, and in the local `.env` (your address, then the
partner's).

- [ ] With `ALLOWED_EMAILS` unset: sign-in with your account is refused
      and the sign-in page says "This Google account is not allowed to use
      this app." Set it and restart `yarn dev`.
- [ ] Sign in with an account that is not listed: the same message, and
      `node scripts/count-rows.cjs` shows no new `User` row.
- [ ] Signed in, remove your address from `.env` and restart: `/`,
      `/dashboard` and `/auth/signin` load without a redirect loop and
      show you signed out; an API call answers 401. Put it back: signed in
      again without signing in anew.

## Issue 6: household migration and decimal money (PR #94, merged)

Merged 2026-12-02, after the `prod` migration
(`docs/progress/2026-12-01-household-migration-session.md`). What is still
unticked here runs on `master`.

Ran 2026-12-02 on the phone, through the API instead of a browser (results
and counts: `docs/progress/2026-12-01-household-migration-session.md`).

Database, from the branch's worktree (`.env` linked, fingerprint `nonprod`):

- [x] `node scripts/check-money-migration.cjs before`: exit 0, nothing below
      the cent, no mismatches.
- [x] `yarn prisma migrate status` with the migration pending: exit 1, so
      `CLAUDE.md` now prompts for `deploy` instead of chaining it.
- [x] `yarn prisma migrate deploy` (say first: it changes `nonprod` for
      everyone). Whether it ran as one transaction was not seen.
- [x] `check-money-migration.cjs after`: exit 0, one household, no user or
      account without one; the `diff` of the compared blocks prints nothing.
- [x] Drift check, the `prisma migrate diff` in the handover: no
      difference.

`master`'s code against the new schema (a worktree of `origin/master`):

- [x] Accounts list loads. New account with balance 100; income 50 → 150;
      edit it to 60 → 160; expense 20.50 → 139.50; delete the income →
      79.50; dashboard loads. A wrong balance is the silent failure. If any
      step fails, stop: the `prod` migration and the merge must then happen
      back to back.

The branch's code (`yarn dev` in its worktree):

- [x] The same sequence as above, same balances.
- [x] Account page, the statistics behind its chart, both edit pages, the
      transactions list (server render, 200).
- [ ] In a browser: the chart draws and both edit modals open over the
      list (the API run loaded the pages, not the intercepted modals).
- [x] Every money field is a JSON number, not a string.
- [x] CSV downloads: a negative balance reads `-12.30`, no apostrophe.
- [x] An amount of 0.004 → 400; an account balance above 1,000,000,000 → 400.
- [x] Clean up the smoke data (below) and remove the `master` worktree.

## Issue 6: household ownership (PR #102)

Stacked on the household migration (PR #94), after the allowlist (PR #101)
is merged; needs both partners in `ALLOWED_EMAILS`.

- [x] Signed in from before this branch: the dashboard loads without signing
      in again (the token gains a household on the next request). Vlad,
      production, 2026-12-03, after PR #102 deployed. Seen
      through the API only (2026-12-02, `nonprod`): a minted cookie without
      `householdId` got the household from `/api/auth/session` and loaded
      `/dashboard`.
- [ ] The partner signs in (a second browser or profile) and sees the same
      accounts, balances and transactions; a transaction either one adds
      shows for the other after a reload.
- [x] Without reloading: one partner has the transactions page open, the
      other adds an expense; switching back to that tab (or app) shows the
      new entry and balance within a second or two, also inside the
      5-minute window the list hooks treat as fresh.
- [x] The lock race: in two browsers on one transaction, one moves it to
      another account of the same currency while the other edits its
      amount; both go through (neither answers 404), and both accounts'
      balances equal opening balance plus income minus expense.
- [x] Two browsers adding transactions to one account at once: both land,
      the balance is right.
- The three checks above: Vlad, 2026-12-03, two browsers on his own account
  (no partner yet); the partner check above stays open.
- [x] (PR #103) The transactions list and the
      details page show who logged each entry by first name ("by Vladislav",
      "Logged by"), not the full Google name; it
      stays after editing the transaction and after a reload. Vlad,
      production, 2026-12-03.

## Issue 110: trial logging fixes

On a phone, production, after the merge:

- [ ] Edit a transaction: the amount shows the saved value with two decimals
      ("12.30"), a tap opens the decimal keypad (with a decimal key on the
      iPhone), "12,50" saves as 12.50, and "12.345" or an empty field is
      refused.
- [ ] Add an expense to a USD account: the toast says "$…", not "€…".

## Shopping list page (PR #118, merged 2026-12-04)

API and server render checked on `nonprod` from the phone with a minted
cookie (2026-12-04); these need a real browser and two phones.

- [ ] "Shopping" in the top bar (desktop) and the bottom bar (phone; six
      items at 375px, labels not clipped).
- [ ] Add "milk": typing "mi" shows suggestions after a short pause; picking
      one adds it under its section; a new name shows the category select.
- [ ] "Quantity and note": the quantity field opens the decimal keypad;
      "1,5" kg is accepted and shows as "1.5 kg"; "1.2345" shows the error
      and Add stays disabled.
- [ ] Tick and untick your own item (the row strikes through and back).
      Your partner's tick shows "✓ <their name>" and its button does nothing.
- [ ] Two phones: an item added on one appears on the other within about
      15 seconds with the page open, and at once on returning to the app.
- [ ] Delete an item: it disappears at once and the toast offers Undo,
      which brings it back (ticked again if it was your tick); with the
      network off, the delete fails and the item comes back with an error
      toast.
- [ ] Two phones: tick an item on phone A, then add an item on phone B;
      it appears on A within about 15 seconds without leaving the app (the
      refresh keeps running after a tick).
- [ ] An empty list shows "Nothing on the list".

## Shopping trips and receipts (PR #119, merged 2026-12-04)

The API (log and attach, undo, prices, extra lines, the last price
elsewhere) and the server render were checked on `nonprod` from the phone
(2026-12-04); these need a browser.

- [ ] Tick two items, "Finish trip (2)": the dialog offers known shops as
      you type; "Log it now" with an account and the decimal keypad; Finish
      opens the receipt, the items are off the list, the account's balance
      dropped by the amount, the expense shows in Transactions as Food &
      Groceries with the shop as description.
- [ ] Log an expense with "+", then Finish trip → "Already logged" lists it;
      attaching it opens the receipt and logs nothing new.
- [ ] Receipt: brand, variant, quantity with unit, price; Save appears only
      after a change; the unit price and "last … at …" show; the footer's
      difference turns amber and "Done" asks to confirm.
- [ ] A known product of a kind shows as a chip on the receipt and, once
      the kind is picked, on the list's add form ("Any" or that product).
- [ ] "Not on the list" adds a line; deleting a line removes it.
- [ ] "Undo trip" (only before any price): items back on the list,
      unticked; the toast says the expense stays.
- [ ] "Receipts to enter" on the list links each pending trip.
- [ ] Landing page and sign-in page list the shopping list.

## Shopping prices (PR #122, merged 2026-12-04)

Server renders and the tags API checked on `nonprod` (2026-12-04, also
under `next start`); these need a browser.

- [ ] "Prices" on the list opens every kind with where it is cheapest now.
- [ ] A kind's page ranks cheapest first, one block per currency and unit;
      tag chips filter it and "All" clears the filter.
- [ ] A product's page lists its purchases newest first, each opening its
      receipt; tags typed as "marinated, premium" save and show as chips on
      the kind's page.
- [ ] On a receipt, a line's kind name opens that kind's prices.

## Shopping without signal (PR #120, merged 2026-12-04)

The queue was run against `nonprod` from the phone through the real
modules (2026-12-04: send in order, resend without duplicates); these need
a phone in airplane mode.

- [ ] Open the list, switch on airplane mode: tick and untick items, add
      "bread"; each shows at once, with "N changes waiting to send".
- [ ] Still offline, tick "bread" and Finish trip: only "Log it now" is
      offered; finishing says it is saved on the phone and stays on the
      list.
- [ ] Close the app, switch airplane mode off, open it again: the badge
      empties within a few seconds, the trip appears under "Receipts to
      enter" (listed by the day it was sent), its expense in Transactions is
      dated when it was finished, and the other phone shows the changes.
- [ ] Delete an item added offline before the signal is back: it never
      reaches the other phone.

## Shopping audit fixes (PRs #123 and #124, merged 2026-12-04)

Checked from the phone against `nonprod` on 2026-12-04, through the API and
with headless Chromium: the receipt's add-line form, a new brand on the
list, delete refused for a partner's tick, the recent shops, the prices
index, the kind category round trip, and the income guard. These still need
two signed-in phones:

- [ ] Partner A ticks an item; on partner B's phone its delete button is
      disabled and reads "in A's basket".
- [ ] Add "Chicken wings" with a new brand, then add it again: the new brand
      is a "Which one" choice the second time.
- [ ] Type a brand, then change the item's name: the brand field empties.
- [ ] Prices lists kinds by category, including kinds with "No prices yet".
      A kind's page changes its category, and the list moves the item to
      the new section within 15 s.
- [ ] With six or more trips waiting for prices, "Receipts to enter" shows
      five and "Show all (N)".
- [ ] Edit a trip's expense to Income: refused with "This expense pays for
      a shopping trip".

## Recipe pages (PR for recipes slice 2)

A headless Chromium run on the phone (2026-12-05, `nonprod`, minted cookie)
covered the form end to end: picking a kind, a new kind with a category, an
amount with a comma, reordering, the name clash keeping the form, the
blank-rows message, edit, the filter and delete with its confirm. Left for a
real phone:

- [ ] `/shopping/recipes/new` on a phone: every row's buttons and the Save
      button are reachable above the bottom bar, and the keyboard does not
      hide the kind suggestions.
- [ ] `/shopping`: the add form still suggests kinds and asks a new kind's
      category (its rules moved into `pickKind()`; a review found no
      change).

## Add to list (PR for recipes slice 3)

A headless Chromium run on the phone (2026-12-05, `nonprod`, minted cookie)
covered the screen: servings 2 → 4 doubled the amounts, a hand-edited amount
stayed when servings went back, an unticked row was left out, "Add 4 items"
added four rows with the toast naming the dish, and Undo removed them. Left
for a real phone:

- [ ] `/shopping/recipes/<id>/add` on a phone: the rows' amount and unit
      fit beside the name, and the Add button is reachable above the bottom
      bar.
- [ ] Undo after the partner ticked one of the added rows (a second signed-in
      account): the toast names that row as staying, the others go.

## Trip merge (PR for recipes slice 4a)

- [ ] Tick two rows of one kind (say "Milk" 1 L and "Milk" 500 ml) and finish
      the trip: the receipt shows one Milk line, 1.5 L.
- [ ] Delete that receipt line: both rows come back on the list, unticked.

## Merged line (PR for recipes slice 4b)

- [ ] Add a dish that shares a kind with a hand-added row: one line with the
      total and the dish name.
- [ ] Open ▾ and delete one entry: Undo puts it back.
- [ ] Tick the line on one phone: the partner sees it ticked by you, and a
      dish added afterwards shows as a new unticked line.
- [ ] Delete a line of several rows: the confirm appears, then the line is
      gone.
- [ ] Tick a line in airplane mode, then reconnect: every row arrives.

## Cleanup

- [ ] Delete the `Smoke` transactions, then set each `Smoke` account's
      balance to 0, then delete the accounts (`CLAUDE.md`, Data: an account
      with a balance answers 409).

## Not page checks (do when convenient)

- [ ] Open the purchases CSV export (PR #121) beside the other two:
      quantities keep 3 decimals, tags in one cell, a brand starting with
      `=` stays text.
- [ ] Open both CSV exports in LibreOffice or Excel: columns intact, accented
      text readable, a description starting with `=` shows as text
      (`docs/progress/2026-11-15-csv-export-session.md`).
