# Session Log – 2026-12-02 (overnight: issue 6 finished, issues 42–44)

## Session focus

Vlad delegated the night's work before going to sleep and asked for stacked
PRs so nothing touches `prod`. Written on the phone (Pocket Shell): no
database, no browser, no Google sign-in. Nothing was merged and no PR was
opened: the branches are pushed, and the PR texts wait for approval
(`.superpowers/` is not used; drafts are below).

## The stack

Each branch is cut from the one above it; merge top-down, after PR 94.

| Branch                                     | Issue                           | What                                                                          |
| ------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------- |
| `feat/household-decimal-migration` (PR 94) | shared household (6)            | migration, decimal money (earlier session)                                    |
| `feat/household-allowlist`                 | 6                               | `ALLOWED_EMAILS` at sign-in, revocation on the next request                   |
| `feat/household-ownership`                 | 6                               | every owner filter on the household, jwt join, two-statement transaction lock |
| `feat/household-author`                    | 6 (closes it)                   | who logged each transaction, list and details                                 |
| `feat/phone-fast-entry`                    | fast entry on a phone (42)      | bottom bar with "+", decimal keypad, remembered defaults, 44px targets        |
| `feat/pwa-install`                         | install to the home screen (43) | manifest, icons, Apple web-app tags                                           |
| `feat/monthly-report`                      | monthly report (44)             | `/reports` by category per currency, one money formatter                      |

## Checks (each run on its own, in the branch's worktree)

| Branch      | Tests                          | Lint                              | Prettier, tsc | Build                                 |
| ----------- | ------------------------------ | --------------------------------- | ------------- | ------------------------------------- |
| allowlist   | 20 files, 222 passed, 0 failed | exit 0, 7 old no-console warnings | exit 0        | exit 0                                |
| ownership   | 22 files, 237 passed           | exit 0, same 7                    | exit 0        | exit 0                                |
| author      | 23 files, 242 passed           | exit 0, same 7                    | exit 0        | exit 0 (before the GET test commit)   |
| phone entry | 24 files, 254 passed           | exit 0, same 7                    | exit 0        | exit 0                                |
| PWA         | 25 files, 256 passed           | exit 0, same 7                    | exit 0        | exit 0                                |
| report      | 28 files, 271 passed           | exit 0, same 7                    | exit 0        | exit 0 (before the route test commit) |

Reviews (`task-reviewer-capable`, opus), each branch: allowlist approved
(docs fixed after), plus a security review, approved with no findings;
ownership approved after a docs round, plus a security review, no findings;
author approved (its GET test added); phone entry changes requested (3-decimal
amounts saved silently, Add below the fold, small options), fixed, approved;
PWA approved (comments and docs corrected, manifest `id` added); report
changes requested (two amounts not using the formatter), fixed, approved.

PWA, observed with `next start` on port 3123: `/manifest.webmanifest`,
`/icon/192`, `/icon/512` and `/apple-icon` answer 200 with PNGs of those
sizes; every page links them once the layout stopped setting `icons`.

## Calls made (reversible), recorded for review

- PR 4 of issue 6 was split: the author display is its own PR, which closes
  #41.
- PRs were drafted, not opened: the user-level rule asks for approval of
  every posted text. A pushed branch without a PR runs no CI, so the local
  runs above are the only evidence so far.
- A refused sign-in shows "This Google account is not allowed to use this
  app."; any other sign-in error "Sign-in did not work. Try again."
- A session without a household counts as signed out on both sides; the jwt
  callback logs and refuses when there is not exactly one household.
- The fast-entry defaults live in `localStorage` per device (not per user
  in the database); "No category" clears a remembered category.
- The bottom bar has Dashboard, Accounts, Transactions, Report and "+".
- The report's month is UTC (like the server), `?month=YYYY-MM`.
- One formatter, `formatMoney`: symbol, en-US separators, always two
  decimals (USD shows `$`, no longer `US$` in the list).

## Spec amendments

The household spec's two "a test covers it" lines (refused account leaves no
row; how `useSession()` reports a user-less session) are amended: one was
confirmed in the next-auth source, the other moved to the browser checklist.

## Still open

- Vlad: approve or edit the PR texts below; then they are opened in stack
  order. PR 94's own rollout steps (`nonprod` checks, `prod` migration)
  come first, and `ALLOWED_EMAILS` must be set in Vercel before the
  allowlist PR deploys, or everyone is locked out.
- Browser checks for every branch: `docs/browser-checks.md`.
- Issue 10 (dry run with both partners) needs everything above deployed.

## PR drafts

Base of each is the branch above it in the table. Milestone "Family M1:
start the trial", assigned to Vlad.

1. **feat(auth): allow only listed emails to sign in**: allowlist,
   revocation, refusal message; set `ALLOWED_EMAILS` in Vercel first. Part
   of #41.
2. **feat(household): scope every query to the household**: household
   owner filters, jwt join, two-statement lock; browser checks include the
   two-browser race. Part of #41.
3. **feat(transactions): show who logged each entry**: author on the list
   and the details page. Closes #41.
4. **feat(transactions): fast entry on a phone**: Closes #42 (after its
   browser checks).
5. **feat(app): make the app installable on phones**: Closes #43 (after the
   phone checks; sign-in from the installed app needs production).
6. **feat(reports): add the monthly report by category**: Closes #44.

Each body: what changed (from the commit messages), the checks row above,
the review outcome, and the browser checks still owed.
