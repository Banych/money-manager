# Shopping list, slice 1: overnight session (2026-12-03/04)

Vlad asked (00:30-ish): keep working on the shopping list until the morning,
by the plan; no merge and no PR; review with agents and repeat until the
reviewers find no issues. Everything below is on local branches, not pushed
(superseded: shipped the same day, see "Shipped" at the end).

## What is built

Spec: `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`
(approved 2026-12-04). Slice 1 (list, trips, receipts, offline, export) is
complete as five stacked branches, each cut from the one before:

| PR  | Branch                          | Head                 | Plan                                | What                                                                                |
| --- | ------------------------------- | -------------------- | ----------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | `feat/shopping-schema-list-api` | `d8c6545`            | `…-shopping-schema-and-list-api.md` | All seven tables (one additive migration), the list API                             |
| 2   | `feat/shopping-list-page`       | `a0d9980`            | `…-shopping-list-page.md`           | `/shopping`: grouped list, add with suggestions, tick, delete, 15 s refresh, nav    |
| 3   | `feat/shopping-trips`           | `983f5a9`            | `…-shopping-trips-and-receipts.md`  | Finish trip (log or attach), undo, receipt step, unit and last prices, landing copy |
| 4   | `feat/shopping-offline`         | `1b9aa3b`            | `…-shopping-offline.md`             | Working without signal: the queue, sent from every page                             |
| 5   | `feat/shopping-export`          | this record's commit | `…-shopping-purchases-export.md`    | Purchase lines CSV export                                                           |

Merge them in order (each PR's base is the previous branch, or rebase each
onto `master` after the previous merges).

**Before PR 1 merges** (done, see "Shipped"): the migration `20261204120000_shopping_list` must
reach `prod` by hand (CLAUDE.md steps). It is already applied to
`nonprod` (2026-12-04, with Vlad's go-ahead).

## Verification (at each branch head)

- Tests at the top branch: 53 files, 527 passed; `yarn lint`,
  `yarn format:check`, `yarn type-check` exit 0; `yarn build` exit 0 at
  every branch head.
- Real target, `nonprod`, from the phone (no browser): API runs with a
  minted session cookie against `yarn dev`, and server renders of
  `/shopping` and `/shopping/trips/[id]`. Covered: the list API (14
  checks), duplicate names in other case (P2002 on the `lower(name)`
  index), LIKE wildcards in names (5 cases), a full trip cycle (log and
  attach, prices, last price elsewhere, undo, extra line), the offline queue
  through its real modules (send in order, resend without duplicates), and
  the purchases CSV. Every smoke row was deleted (0 left).
- Not covered (needs a browser and two phones): the sections added to
  `docs/browser-checks.md` for the list page, trips and receipts, without
  signal, and the purchases CSV in a spreadsheet.

## Reviews

Each PR got a whole-branch review (`task-reviewer-capable`, opus) and was
fixed and re-reviewed until a round came back with no findings: PR 1 in 3
rounds, PR 2 in 7, PR 3 in 4, PR 4 in 9, PR 5 in 3. Security reviews
(PR 1, PR 3, PR 4 with PR 5) found nothing. The offline queue took the most
rounds: a refused add, a late tick, a missing Web Locks API, a stale tab and
corrupt storage could each jam it; all have tests now.

## Calls made overnight (check these)

- **Untick only your own tick** (spec said "untick freely"): a partner's tick
  means it is in their basket, maybe in another shop.
- **Undo keeps the expense** (spec: delete it when the trip logged it):
  telling the two apart needs a column the migration lacks, and `nonprod`
  was not to get a second migration without you. Parked.
- **Optional relations refuse deletes** (`ON DELETE RESTRICT`) for a kind's
  category and an item's product, as the spec's "refused (409)" says.
- **Last price elsewhere** compares only the same unit base, dated by the
  expense; a 5xx in the offline queue is retried and given up after 5; a
  queued tick answered 404/409 counts as done; writes time out after 10 s
  so a hung request is queued; changes queue while earlier ones wait, so
  nothing overtakes them.
- **Tags have no entry field yet**: they first matter on the comparison
  page (slice 2).
- **The finish dialog's toast, receipt Done** saves typed lines first and
  asks about a difference only when every line has a price.
- **Export rows** are ordered by trip creation (a deleted payment has no
  expense date).

The full list, with what each costs if wrong, is in each plan's ledger
(`.superpowers/sdd/<plan>/progress.md`, git-ignored) and summarised in the
morning message.

## Incident

Starting `yarn dev` once passed the `nonprod` connection string through
the shell tool's environment option, and it appeared in a background task's
label in the session. **Rotate the `nonprod` connection string** (Prisma
console) and update the phone's `.env` (`mm-env-set`), CachyOS's `.env`
and Vercel's Preview and Development values. After that, `yarn dev` was
started only through a script that reads `.env` itself.

## Slice 2: price comparison (branch `feat/shopping-prices`)

Cut from `feat/shopping-export`, so it is PR 6 in the stack. Plan
`docs/superpowers/plans/2026-12-04-shopping-price-comparison.md`.

- Built: `/shopping/prices` (each kind and where it is cheapest now),
  `/shopping/kinds/[id]` (cheapest first, one block per currency and
  unit, tag chips as `?tag=`), and `/shopping/products/[id]` (price
  history and a tags editor, `PATCH /api/shopping/products/[id]`).
  "Prices" is linked from the list; a receipt line's kind links to its
  page, and the receipt links its expense.
- Calls made: on one date, the cheaper of a product's two purchases at a
  shop wins; a repeated `?tag=` uses its first value; tags are unique
  ignoring case.
- Verified at `deb129c`: 57 files, 550 tests passed; tsc, lint, format
  and build exit 0. Checked on `nonprod` under `next start`
  (ranking, tag filter, history, foreign ids 404, cleanup to 0).
- Reviews: whole-branch rounds 1–3 (the last had no findings); security
  round 1 found nothing.

## Next

- Slice 3 (recipes link), slice 4 (spending by product category): not
  started.
- GitHub issues for the shopping list do not exist yet; draft them for
  approval before the PRs (superseded: see "Shipped").

## Shipped (2026-12-04, later the same day)

- Issues #114 (list, trips, receipts, offline, export), #115 (price
  comparison) and #116 (audit fixes) were posted. All three are closed by the
  merges.
- Vlad ran both shopping migrations on `prod`, `20261204120000_shopping_list`
  and `20261204130000_purchase_line_household_index`, with a one-off script
  that refused anything but those two pending. `migrate status` afterwards
  said "up to date" (his terminal, shared as a screenshot).
- PRs #117–#124 went in as a GitHub stack, merged bottom-up through the
  async merge API (CLAUDE.md, CI). `master` at `db1f2be` has exactly the
  reviewed tree of `feat/shopping-browse-fixes`; `quality` passed, and
  Vercel deployed it to production (READY).
- Still owed: the phone checks in `docs/browser-checks.md` (now against
  production), removing the `nonprod` seeds, and rotating the `nonprod`
  connection string.
