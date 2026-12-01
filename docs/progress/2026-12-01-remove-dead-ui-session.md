# Session Log – 2026-12-01 (remove fake and dead UI)

## Session Focus: issue 2

Issue 2 in `docs/family-plan.md` (#37): no mock widgets, no controls that do
nothing, no copy that claims features the app lacks.

## What changed

- Dashboard: the Groceries, Analytics and Planned Purchases mock widgets and
  the disabled "View Reports" button are gone. The accounts widget's green
  "trend" arrow went too: it only meant the total was above zero.
- `/accounts/[id]`: the "Account Settings" button (empty handler) is gone.
- Avatar menu: name and email are a label, no longer a link to a
  `/profile/…` page that does not exist.
- Landing page: "Expenses & Income" now links to sign-in like the accounts
  card; the Analytics and Planned Purchases "Coming Soon" cards are gone.
- Sign-in page: dropped "Share expenses with family members" (until issue 6)
  and the footer that cited a terms of service and privacy policy that do not
  exist.
- Deleted the four mock/empty widget files and the empty `account-stats.tsx`;
  cut `account-details-data.ts` to `formatCurrency` and `account-insights.ts`
  to its display helpers (the mock generators had no callers).

## Verified

- `yarn validate` exit 0 (6 lint warnings, the same count as `master`),
  `yarn test` 9 files, 120 tests passed, exit 0; `yarn build` exit 0.
- The production build served locally with placeholder env: `/` answers 200
  and shows two cards, each with "Sign In to Access", no "Coming Soon".

## Not verified

- The signed-in pages (dashboard, an account page, the avatar menu) in a
  browser: this session ran on the phone, with no `.env` and no browser. The
  sign-in page renders on the client, so its copy was not seen either.

## Next

- A signed-in look at `/dashboard`, `/accounts/[id]` and the avatar menu on
  `localhost:3000` before merging; then issue 3 (dates and dashboard totals).
