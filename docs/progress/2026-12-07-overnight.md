# Overnight session, 2026-12-07

Vlad turned overnight mode on at 00:52 UTC, relayed by the claude-dd
session. At 00:53 he wrote himself: "in overnight mode finish parked
items". The order was:

1. finish the balance check;
2. the parked items;
3. the transfers design and plan;
4. this log.

Nothing was merged or pushed to `master`. Nothing touched `prod`. Every
branch below is pushed with no PR. `nonprod` got one migration (the balance
check's) and test rows, all of them deleted again.

## Decisions waiting for Vlad

1. **Open the PRs yourself.** `gh pr create --draft` was refused by Claude
   Code's auto-mode classifier at 00:57, and I did not try to get around it.
   No branch has had a CI run: `quality` runs on PRs only. Each branch's PR
   text is below, ready to paste. Open them in the merge order below.
2. **The `prod` migration for the balance check**,
   `20261207120000_account_checks`, must run before `feat/balance-check`
   merges. Use `scripts/migrate-prod.sh` from that branch. It is additive
   (one table). It ran on `nonprod` at 00:59: before-check passed, and the
   after-check printed "checks: 0 foreign keys: 3 index: 1".
3. **After `chore/seed-and-types` merges, run `yarn seed:nonprod` once.** It
   renames `nonprod`'s seed rows to the new cuid-shaped ids. I tried the
   rename at 02:02 (3 accounts and 12 entries moved, balances unchanged) and
   then renamed them back, so the old seed on `master` keeps working until
   the merge.
4. **Check the transfers calls.** The spec's "My calls" list has 8; the
   main ones:

   - two linked entries rather than a new type;
   - no fee field;
   - accounts fixed once saved;
   - transfers left out of Home's latest entries and the Spending chips, but counted on an account's own page;
   - a deleted account leaves a half transfer.

   The spec and plan are self-approved overnight. No transfers code exists
   yet. Its PR A needs a second `prod` migration later.

5. **The parking-lot follow-up** (section near the end) is one docs commit
   to make after the stack merges. The branches could not delete every row
   they close without conflicting with each other.

## The stack, in merge order

A trial merge of all seven code branches onto `master` in this order
(02:27, detached scratch worktree) was clean. The merged tree passed:

- `yarn type-check`: exit 0;
- `yarn test`: 99 files, 1044 tests passed;
- `yarn lint`: no errors.

Two conflicts found on the first try were fixed on the branches: a
parking-lot row next to the balance check's new row, and two test blocks
both appended at the end of `balance.test.ts`.

| #   | Branch                      | What                                                                                                                                  | Proof                                                                                                                                                                                                                                                    |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `docs/balance-check-spec`   | Balance check spec (Vlad-approved), plan (self-approved after 2 plan-check rounds and an Opus review), and the UI/UX-pass parking row | docs only                                                                                                                                                                                                                                                |
| 2   | `feat/balance-check`        | Bank checks per account (closes the redesign's item 7)                                                                                | lint 0, format 0, tsc 0, tests 101 files / 1027, build 0; real app on `nonprod`; task-reviewer-capable APPROVED, security-reviewer APPROVED                                                                                                              |
| 3   | `fix/api-hardening`         | 7 parked API error-handling rows                                                                                                      | lint 0, format 0, tsc 0, tests 98 / 978, build 0; review CHANGES_REQUESTED (parking rows only) → fixed; security APPROVED                                                                                                                                |
| 4   | `chore/remove-dead-code`    | The unused totals and statistics APIs and their hooks                                                                                 | lint 0, format 0, tsc 0, tests 96 / 958, build 0; review CHANGES_REQUESTED (lint imports, a stale row, a leftover match) → fixed; morning re-review: README row dropped, re-reviewed APPROVED                                                            |
| 5   | `fix/ui-parked`             | 8 small UI rows                                                                                                                       | lint 0, format 0, tsc 0, tests 98 / 970, build 0; `next start` checks of the add form, the link-preview tags and the recipe labels; review APPROVED (minors fixed)                                                                                       |
| 6   | `fix/client-state`          | Spending's zone key, the Monday rollover, Home refresh after any change, clearing the offline queue on sign-out                       | lint 0, format 0, tsc 0, tests 98 / 977, build 0 (head `df7d053`); review CHANGES_REQUESTED (sign-out could drop waiting changes) → fixed                                                                                                                |
| 7   | `chore/seed-and-types`      | Seed ids editable in the app, the seed recomputes a moved-to account, `@types/node` ^22, worktrees ignored                            | lint 0, format 0, tsc 0, tests 98 / 974, build 0 (head `159e94e`); `nonprod` rename run; review CHANGES_REQUESTED (old rows could double) → fixed                                                                                                        |
| 8   | `fix/auth-and-delete-race`  | Account delete under a lock; the `blob:` redirect hardening                                                                           | lint 0, format 0, tsc 0, tests 98 / 979, build 0; `nonprod` race run (old flow 40P01, new flow clean, create in flight → 409), recorded in `docs/progress/2026-12-07-account-delete-race.md`; task-reviewer-capable APPROVED, security-reviewer APPROVED |
| 9   | `docs/transfers-spec`       | Transfers spec and plan, self-approved overnight                                                                                      | Opus review CHANGES → folded in; plan-checker round 1 DEFECTS (including a lock-order deadlock) → fixed; round 2 DEFECTS (six text gaps; the new lock order holds) → fixed; self-approved                                                                |
| 10  | `docs/overnight-2026-12-07` | This log                                                                                                                              | docs only                                                                                                                                                                                                                                                |

`feat/balance-check` is stacked on `docs/balance-check-spec`: open its PR
against that branch, or merge the docs PR first. Every review was a read-only
agent with a tamper check (HEAD and `git status` before and after). One
mismatch, on `fix/client-state`, came from reusing a variable name of my
own. HEAD was unchanged.

## PR texts

Each needs a title, then the body, then the milestone ("Family M2: trial",
which has no open issue) and you as assignee. None closes an issue.

### 1. docs: balance check spec and plan

> The balance check's design (approved 2026-12-07) and its plan, self-approved overnight after two plan-check rounds and an Opus review. Also parks a full UI/UX finishing pass.

### 2. feat(accounts): check an account against the bank

> Each account can record a check against the bank app: the bank's figure as typed, the app's figure at that moment, who and when. A mismatch offers "Add the missing entry" (prefilled) or "Set the balance to the bank's figure". The Accounts list shows each account's last check and flags stale or failed ones. The success test prints the last check per account.
>
> - New table `AccountCheck` (migration `20261207120000_account_checks`, additive). **Run it on prod before merging** (`scripts/migrate-prod.sh`; checks file included).
> - The app's figure is always the server's, read under the account lock, less entries dated after now.
> - Checks: lint, format, tsc, 1027 tests, build. A real-app run on nonprod covered a mismatch, the prefill, setting the balance, and the list, in light and dark. The test rows were deleted.
> - Reviews: whole branch and security, both approved.

### 3. fix(api): close the parked error-handling gaps

> `POST /api/transactions`:
>
> - malformed JSON now answers 400;
> - a 500 no longer leaks `error.message`, and is logged.
>
> The transaction id routes log their 500s.
>
> `PUT /api/accounts/[id]`:
>
> - a missing account is 404, not 500;
> - a negative balance sent alone is refused for a cash or prepaid account.
>
> Recipes:
>
> - `POST /api/recipes` answers 404, not 201 with `null`, when the recipe is gone at read-back;
> - a method of only spaces is stored as none.
>
> Closes seven parking-lot rows. Checks: 978 tests, build. Reviews: whole branch (parking rows fixed), security approved.

### 4. chore: remove the totals and statistics APIs

> `GET /api/transactions/totals` and `GET /api/accounts/[id]/statistics` have had no caller since Home and the account page were rebuilt. They go with their tests and four hooks, and the README's statistics row. Closes three parking-lot rows. Checks: 958 tests, build. Reviewed twice; the second review approved.

### 5. fix(ui): close the small parked UI gaps

> - "No category" stays shown once picked.
> - The shopping pickers say "Other items".
> - A refused amount says what is allowed.
> - The account edit explains Current Balance.
> - Recipe ingredient rows have distinct accessible names and a linked amount error.
> - A saved recipe can't be saved twice.
> - Toasts clear the bottom bar at 600–767px.
> - Link previews point at the production domain.
>
> Checks: 970 tests, build. Checked in `next start`. Review approved.

### 6. fix(client): keep Spending, Home and sign-out state fresh

> - Spending's and the account page's list cache key carries the phone's zone.
> - A Spending page left open past Monday midnight moves to the new week.
> - Home renders again after a change saved on Spending or Shopping (`ChangeCounter` in the layout).
> - Sign-out clears the offline shopping queue only after the sign-out went through (a refusal next-auth answers as a success included), and asks first when changes are waiting. The steps are `signOutAndClear()` in `src/lib/sign-out.ts`, tested for their order.
>
> Checks: 986 tests, build. Reviewed twice; the second review approved.

### 7. chore: fix the seed ids and node types

> - Seed ids are cuid-shaped, so seed entries can be edited in the app. A run renames rows still under the old ids, and deletes old rows a newer seed already has.
> - The seed recomputes an account a seed entry was moved to.
> - `@types/node` ^22 (Node 22).
> - `.claude/worktrees/` is git- and Prettier-ignored.
> - Where both old and new ids exist, entries in an old seed account move to the new one before the old rows are deleted, and an account an old entry had been moved to is recomputed.
>
> **After merging, run `yarn seed:nonprod` once.** Checks: 975 tests, build; rename tried on nonprod (the delete path in tests only). Reviewed three times.

### 8. fix(accounts): delete under a lock, harden the sign-in redirect

> `DELETE /api/accounts/[id]` checks the zero balance and deletes in one transaction. It locks the account's entries and then the account, the order every entry edit uses.
>
> - Before: the old flow deadlocked beside an edit (40P01, reproduced on nonprod), and an entry created in between vanished with the account.
> - Now: such an entry shows in the balance (409).
>
> The sign-in redirect accepts same-origin http(s) URLs only. A `blob:` URL passed the origin check before.
>
> Checks: 979 tests, build. Run record in `docs/progress/2026-12-07-account-delete-race.md`. Reviews: whole branch and security, both approved.

### 9. docs: transfers between accounts, spec and plan

> Two linked entries per transfer, kept out of household spending and income figures, editable and deletable as one. Self-approved overnight after an Opus review and the plan-checker (which caught a lock-order deadlock in the first draft). Two PRs: A (data, API, exclusions) and B (screens). "My calls" in the spec are for checking.

## Morning re-review (2026-12-07)

Five branches went out overnight with review fixes no reviewer had seen.
Vlad asked for them to be re-reviewed before the PRs open:

- `fix/api-hardening`: APPROVED.
- `docs/transfers-spec`: plan check round 3 READY; three wording fixes and
  one follow-up folded in, reviewed APPROVED.
- `chore/remove-dead-code`: the dashboard-totals row is left for the
  follow-up below on purpose; the README's statistics row dropped;
  APPROVED.
- `fix/client-state`: CHANGES_REQUESTED. Nothing tested the sign-out
  order, and next-auth answers a sign-out it refused (CSRF not verified)
  like a success, so the queue was cleared with the user still signed in.
  Fixed and APPROVED.
- `chore/seed-and-types`: CHANGES_REQUESTED twice. Deleting the old seed
  accounts cascaded away entries that were not the seed's, nothing tested
  rename-before-delete, and then an account an old entry had been moved
  to was not recomputed. All fixed.

Every fix ran lint, Prettier, `tsc` and the tests in parallel, then the
build, all exit 0. The minor findings not fixed are in the parking-lot
follow-up below.

## Parking-lot follow-up (one commit after the stack merges)

**Delete** these rows. Each is closed by the branch named, but deleting it
there would have conflicted with a neighbouring row deleted on another branch:

- "Account delete can deadlock with a concurrent transaction edit/delete on the same account,…", its 2026-12-02 premise-change row, plus "`authConfig.callbacks.redirect` lets `blob:<app origin>/…` through, because a `blob:` URL …": `fix/auth-and-delete-race`;
- "Deleting an account or changing its currency does not invalidate the cached dashboard tota…": moot after `chore/remove-dead-code`;
- "On screens 600–767px wide (a large phone in landscape) the toast can sit behind the phone'…" and "The kind page names a kind without a category "Other items" under its title, but its "Cate…": `fix/ui-parked`;
- "`RefreshOnChange` counts saved changes only while an instance is mounted: Home → Spending …": `fix/client-state`;
- "`.claude/worktrees/` is not git-ignored: `git add -A` in the main checkout commits a workt…" and "The seed's ids (`seed-tx-01`, `seed-account-cash`, …) are not cuids, and the transaction e…": `chore/seed-and-types`.

**Add** these rows (2026-12-07, from tonight's reviews, none blocks the trial):

- `PUT /api/accounts/[id]`:
  - a type change alone to cash or prepaid on a negative balance is not checked;
  - the type is read before the lock (api-hardening review).
- The accounts routes log their 500s only outside production (api-hardening review).
- A sign-out during an in-flight offline-queue send can save the queue again after it was cleared (client-state review; a narrow window).
- Offline-queue sends are plain `fetch`es, so `ChangeCounter` does not count them; a finish sent on reconnect does not refresh Home on Back (client-state review; was so before).
- Account delete: with the balance at zero, an entry created and then edited between the delete's two lock statements can still end in 40P01 (delete-race review; narrow).
- Sign-out: a change another tab queues while the sign-out request is pending is cleared without being counted in the confirm; a queue held only in memory (storage refused) is not counted either (client-state re-review, 2026-12-07 morning).
- Spending's Monday rollover does not ask again after a refresh that failed offline, so the strip can stay on last week once the signal is back (client-state re-review; unconfirmed how `router.refresh()` fails offline).

## Not done tonight, and why

- **The shopping tabs' counts arriving after the first paint** (parked
  2026-12-06): needs both queries seeded from three server pages and the
  user passed into the row. A UI change across pages, left for a daytime
  session with a browser.
- **The parked code path that needs deleting or keeping**: a product call,
  left parked.
- **The "maybe" items** (an additive column, several small UI and tooling
  rows): not reached.
- **Transfers code**: plan only, as ordered.
- The features, major upgrades, console tasks and product calls triaged as
  "not tonight" at 00:53 stay parked, each for its stated reason.

## Housekeeping

- Worktrees for the parked branches live under the session scratchpad
  (`/tmp/claude-1000/s/322197572122/scratchpad/wt-*`). They are disposable:
  every branch is pushed.
- `nonprod`: the balance-check migration is applied. Seed rows are back
  under their old ids. Every smoke and race row was deleted, and
  `seed:nonprod` re-ran before
  01:19. A "Groceries card (seed)" account seen at
  02:02 is not tonight's work; left alone.
- No local server is left running.
