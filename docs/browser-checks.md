# Browser checks owed

Signed-in checks that sessions on the phone could not run (no `.env`, no
browser). Run them on CachyOS: `yarn dev`, `localhost:3000` (the only local
port Google sign-in accepts), signed in with Google, `.env` pointing at
`nonprod`. Tick a box when it passes; when a section is done, mark its line in
`docs/family-plan.md` and delete the section here. A failure becomes a bug
fix, not a tick.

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

## Issue 6: sign-in allowlist (PR #101, into `master`)

Ships before the household migration (PR #94), so that `prod` refuses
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

## Cleanup

- [ ] Delete the `Smoke` transactions, then set each `Smoke` account's
      balance to 0, then delete the accounts (`CLAUDE.md`, Data: an account
      with a balance answers 409).

## Not page checks (do when convenient)

- [ ] Open both CSV exports in LibreOffice or Excel: columns intact, accented
      text readable, a description starting with `=` shows as text
      (`docs/progress/2026-11-15-csv-export-session.md`).
