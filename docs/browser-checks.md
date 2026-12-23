# Browser checks owed

Signed-in checks that sessions on the phone could not run (no `.env`, no
browser). Run them on CachyOS: `yarn dev`, `localhost:3000` (the only local
port Google sign-in accepts), signed in with Google, `.env` pointing at
`nonprod`. Tick a box when it passes; when a section is done, mark its line in
`docs/family-plan.md` and delete the section here. A failure becomes a bug
fix, not a tick. A check that passed on Android or desktop needs no
separate iPhone run (`docs/decisions/2026-12-04-no-separate-iphone-pass.md`).
Checks that need a real phone (layout above the bottom bar, the partner's
phone, airplane mode) run on production instead, at
`money-manager-simple.vercel.app` (a deployment's own URL and previews stop at
Vercel's login), as the recipe sections did on 2026-12-06. Name what they
create `Smoke …`, finish trips on a smoke account (Undo keeps the trip's
expense) and delete it all afterwards. Prefer existing kinds and shops: the
app cannot delete a kind, product or shop, so a new one stays on the prices
page and in the shop suggestions.

Run 2026-12-23 (headless Chromium through the Playwright MCP, 390×844,
`next start` on `nonprod` at `e4a9868`, signed in with a minted cookie):
it ticked the boxes in the trial logging and shopping sections that name no
other run, and the edit-modals box. "Two phones" were two browser sessions of one
account, plus rows the partner had already ticked; airplane mode was the
browser's offline switch; the decimal keypad was read from the field's
`inputmode`, not seen on a phone. The smoke data was deleted and the row
counts matched the start.

## Setup

- [ ] Main checkout on an up-to-date `master`, then `yarn install` and
      `yarn dev`.
- [ ] Signed in. If `.env` was pointed at another database since the last
      sign-in, sign out and back in first (`docs/databases.md`, the token trap).
- [ ] Smoke-test data: two EUR accounts and one USD account, named
      `Smoke …` so they are easy to find and delete.

## Issue 6: sign-in allowlist (PR #101, merged 2026-12-02)

Shipped before the household migration (PR #94), so that `prod` refuses
unlisted Google accounts before the migration's "exactly one `User` row"
check. Needs `ALLOWED_EMAILS` in Vercel (Production, Preview, Development)
before it deploys, and in the local `.env` (your address, then the
partner's).

Run 2026-12-12 (headless Chromium at 390×844, signed in with a minted
cookie, `next start` on `nonprod`, the server restarted with
`ALLOWED_EMAILS` overridden): the third check passed. The first two passed
only in part, because a headless browser cannot sign in to Google: with the
list empty, or with a cookie for an unlisted address, the API answered 401
and the pages showed signed out; `/auth/signin?error=AccessDenied` showed
the message; and `count-rows.cjs` showed 2 `User` rows before and after. The
Google refusal itself is still unseen.

- [ ] With `ALLOWED_EMAILS` unset: sign-in with your account is refused
      and the sign-in page says "This Google account is not allowed to use
      this app." Set it and restart `yarn dev`.
- [ ] Sign in with an account that is not listed: the same message, and
      `node scripts/count-rows.cjs` shows no new `User` row.
- [x] Signed in, remove your address from `.env` and restart: `/`,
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
      `docs/databases.md` now prompts for `deploy` instead of chaining it.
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
- [x] In a browser: the chart draws and both edit modals open over the
      page they were opened from, the entry's and the account's (the API run
      loaded the pages, not the intercepted modals).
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

- [x] Edit a transaction: the amount shows the saved value with two decimals
      ("12.30"), a tap opens the decimal keypad (with a decimal key on the
      iPhone), "12,50" saves as 12.50, and "12.345" or an empty field is
      refused.
- [x] Add an expense to a USD account: the toast says "$…", not "€…".

## Shopping list page (PR #118, merged 2026-12-04)

API and server render checked on `nonprod` from the phone with a minted
cookie (2026-12-04); these need a real browser and two phones.

- [x] "Shopping" in the top bar (desktop) and the bottom bar (phone; four
      tabs and "+" at 375px, labels not clipped).
- [x] Add "milk": typing "mi" shows suggestions after a short pause; picking
      one adds it under its section; a new name shows the category select
      (passed 2026-12-06 in the recipe phone run).
- [x] "Quantity and note": the quantity field opens the decimal keypad;
      "1,5" kg is accepted and shows as "1.5 kg"; "1.2345" shows the error
      and Add stays disabled.
- [x] Your partner's tick shows on your phone as theirs (passed
      2026-12-06 in the recipe phone run).
- [x] Tick and untick your own item (the row strikes through and back).
      Your partner's tick is labelled with their name and tapping it does
      nothing.
- [x] Two phones: an item added on one appears on the other within about
      15 seconds with the page open, and at once on returning to the app.
      2026-12-23: 10 s, and 1 s on refocus.
- [x] Delete a one-row item: it disappears at once and the toast offers
      Undo, which brings it back (passed 2026-12-06 in the recipe phone run).
- [x] Undo of a deleted item you had ticked brings it back ticked; with the
      network off, the delete fails and the item comes back with an error
      toast.
      2026-12-23: the toast read "Failed to fetch"; fixed the same day to
      say there is no signal and the item stays.
- [x] Two phones: tick an item on phone A, then add an item on phone B;
      it appears on A within about 15 seconds without leaving the app (the
      refresh keeps running after a tick).
      2026-12-23: 17 s.
- [x] An empty list shows "Nothing on the list".
      2026-12-23: with the list request answered empty in the browser.

## Shopping trips and receipts (PR #119, merged 2026-12-04)

The API (log and attach, undo, prices, extra lines, the last price
elsewhere) and the server render were checked on `nonprod` from the phone
(2026-12-04); these need a browser.

- [x] Finish a trip of ticked items: the receipt opens and the items are
      off the list (passed 2026-12-06 in the recipe phone run).
- [x] Tick two items, "Finish trip" ("2 items"): the dialog offers known shops as
      you type; "Log it now" with an account and the decimal keypad; the
      account's balance dropped by the amount, the expense shows in
      Transactions as Food & Groceries with the shop as description.
- [x] Log an expense with "+", then Finish trip → "Already logged" lists it;
      attaching it opens the receipt and logs nothing new.
- [ ] Receipt: a brand and variant typed on a line save (the fields showed on
      2026-12-23, nothing was typed into them).
- [x] Receipt: quantity with unit, price; Save appears only
      after a change; the unit price and "last … at …" show; the footer's
      difference turns orange and "Done" asks to confirm.
- [x] A known product of a kind shows as a chip on the receipt and, once
      the kind is picked, on the list's add form ("Any" or that product).
- [x] Deleting a receipt line removes it and puts its rows back on the
      list (passed 2026-12-06 in the recipe phone run).
- [x] "Not on the list" adds a line.
- [x] "Undo trip" (only before any price): items back on the list,
      unticked; the toast says the expense stays.
- [x] "Prices to add" on the Receipts tab (`/shopping/trips`) links each
      pending trip. 2026-12-23: the rows are links; none was opened from here.
- [x] Receipt page look (2026-12-18 fix): no outer border on the lines,
      the "Not on the list" form or the totals; the disabled add button is
      grey; "Open the expense" is in the link colour; the heading's date
      reads like "14 Dec, 18:59".
- [x] Near midnight, the receipt page: with the phone (or Playwright's
      `timezoneId`) in `Europe/Warsaw` and an expense between 23:00 and 24:00
      UTC, it shows the same day as the phone, with no error 418 in the
      console.
- [ ] Near midnight, the Receipts list: the same with a trip finished between
      23:00 and 24:00 UTC. (2026-12-23: a trip sent at 00:25 UTC showed the
      right day in Warsaw and, a day earlier, in New York, with no error.)
- [x] Landing page and sign-in page list the shopping list.

## Shopping prices (PR #122, merged 2026-12-04)

Server renders and the tags API checked on `nonprod` (2026-12-04, also
under `next start`); these need a browser.

- [x] "Prices" on the list opens every kind with where it is cheapest now.
- [x] A kind's page ranks cheapest first, one block per currency and unit;
      tag chips filter it and "All" clears the filter.
- [x] A product's page lists its purchases newest first, each opening its
      receipt; tags typed as "marinated, premium" save and show as chips on
      the kind's page.
- [x] On a receipt, a line's kind name opens that kind's prices.

## Shopping without signal (PR #120, merged 2026-12-04)

The queue was run against `nonprod` from the phone through the real
modules (2026-12-04: send in order, resend without duplicates); these need
a phone in airplane mode.

- [x] Ticks made in airplane mode all arrive after reconnecting (passed
      2026-12-06 in the recipe phone run).
- [x] Open the list, switch on airplane mode: tick and untick items, add
      "bread"; each shows at once, with "N changes waiting to send".
- [x] Still offline, tick "bread" and Finish trip: no payment choice is
      offered, only an account and amount to log now; finishing says it is saved on the phone and stays on the
      list.
- [x] Close the app, switch airplane mode off, open it again: the badge
      empties within a few seconds, the trip appears under "Prices to
      add" (listed by the day it was sent), its expense in Transactions is
      dated when it was finished, and the other phone shows the changes.
- [x] Delete an item added offline before the signal is back: it never
      reaches the other phone.

## Shopping audit fixes (PRs #123 and #124, merged 2026-12-04)

Checked from the phone against `nonprod` on 2026-12-04, through the API and
with headless Chromium: the receipt's add-line form, a new brand on the
list, delete refused for a partner's tick, the recent shops, the prices
index, the kind category round trip, and the income guard. These still need
two signed-in phones:

- [x] Partner A ticks an item; on partner B's phone its delete button is
      disabled and reads "in A's basket".
- [x] Add "Chicken wings" with a new brand, then add it again: the new brand
      is a "Which one" choice the second time.
- [x] Type a brand, then change the item's name: the brand field empties.
- [x] Prices lists kinds by category, including kinds with "No prices yet".
      A kind's page changes its category, and the list moves the item to
      the new section within 15 s.
- [x] With six or more trips waiting for prices, "Prices to add" shows
      five and "Show all N" (a link-coloured toggle).
- [x] An entry's page opened from Spending (and from Home): the back link
      reads "Back" and goes back; opened by its URL in a new tab it reads
      "Spending" and goes to Spending. (2026-12-23: the frame of "Spending"
      before "Back" was not seen on a tap inside the app.)
- [ ] "added by …" shows only on one-row lines the partner added (on
      2026-12-23 `nonprod` had no such line left unticked).
- [x] A shopping line added twice reads "added 2 times"; its delete asks
      "Remove … from the list (added 2 times)?" with Keep and a red Remove.
- [x] Edit a trip's expense to Income: refused with "This expense pays for
      a shopping trip".

## Shopping tab counts on first paint (overnight, 2026-12-09)

Not run against the app overnight (the night's guard refuses the env file a
session-cookie mint needs). With a slow connection (DevTools → Network →
Slow 4G), cold-load each page:

- [x] `/shopping/recipes` and `/shopping/prices`: the List and Receipts
      pills show their counts in the first paint; they do not widen a moment
      later.
- [x] `/shopping/trips`: the List pill's count is there from the start.

  Both ticked 2026-12-09 (headless Chromium, minted cookie, `yarn dev` on
  `nonprod`): the counts were in the server HTML of all four tabs and
  unchanged after hydration. The airplane-mode item below was not run.

- [ ] Airplane mode, add an item on the list, then open Recipes: the List
      count already includes it. Failed 2026-12-23: with no signal the tap
      on Recipes replaces the app with the browser's offline page (the
      waiting changes survive and are sent on the next load). Likely needs
      the offline app shell parked on 2026-12-04. With signal but the add's request
      failing, the count on Recipes included it.

## Sign-in page accessibility (overnight, 2026-12-14)

No sign-in needed, but it is a browser check owed with the others.

- [x] Sign-in page accessibility (spec
      `docs/superpowers/specs/2026-12-14-signin-a11y-design.md`): with
      `yarn run build` and `yarn run start -- -p 3100`, take an
      accessibility snapshot of `http://localhost:3100/auth/signin` on
      `master` and on the branch. On `master` the "Continue with Google"
      button is expected to hold an unnamed `img` (the Google logo, an svg
      without `aria-hidden`); on the branch it holds none. In the prerendered page
      (`page.request.get('/auth/signin')`, or a snapshot with JavaScript
      off), "Loading..." is a `status`. Not run on 2026-12-14: the
      Playwright MCP tools were absent in the cloud night.
      Run 2026-12-18 (cloud, Playwright 1.64, `next start` with CI's
      placeholder variables, branch `fix/signin-a11y` against master
      `a14afb9`): master's button held `- img` and
      `- text: Continue with Google`; the branch's is a bare
      `button "Continue with Google"`, its svg
      `aria-hidden="true" focusable="false"`. With JavaScript off master
      showed `paragraph: Loading...`, the branch `status: Loading...`.
      Screenshots at 390 px, light and dark, were pixel-identical between
      the two.

## Cleanup

- [ ] Delete the `Smoke` transactions, then set each `Smoke` account's
      balance to 0, then delete the accounts (`docs/code-map/data.md`: an account
      with a balance answers 409, and the API needs `?entries=0`).

## Not page checks (do when convenient)

- [ ] Open the purchases CSV export (PR #121) beside the other two:
      quantities keep 3 decimals, tags in one cell, a brand starting with
      `=` stays text.
- [ ] Open both CSV exports in LibreOffice or Excel: columns intact, accented
      text readable, a description starting with `=` shows as text
      (`docs/progress/2026-11-15-csv-export-session.md`).
