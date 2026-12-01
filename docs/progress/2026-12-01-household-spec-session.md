# Session Log – 2026-12-01 (household and decimal money spec)

## Session Focus: issue 5

Issue 5 in `docs/family-plan.md` (#40): the spec for a shared household and
decimal money, which issue 6 (#41) builds. Docs only; nothing was run against a
database.

## What changed

- Spec: `docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`.
- Decision records: `docs/decisions/2026-12-01-household-ownership.md` and
  `docs/decisions/2026-12-01-decimal-money.md`.
- `CLAUDE.md` points at the spec in "Goal and scope".

## Rulings (Vlad, 2026-12-01)

- Money: `DECIMAL(14,2)`, changed in place, over integer cents in new columns.
- Household: a `Household` table with `householdId` on `User` and
  `FinancialAccount`; the allowlist is the `ALLOWED_EMAILS` variable, over an
  `AllowedEmail` table and over no household at all.
- Revocation on the next request (proposed default, not objected to).
- A small PR to `master` makes the old balance lock safe for `numeric` before
  the `prod` migration, over migrating and merging back to back.

## Found while writing

- A builder-check agent read the spec cold. Its findings, now in the spec:
  - Pre-deploy tokens without `householdId` would have looped between
    `/dashboard` and `/` (or `/auth/signin`), because the client trusts
    `useSession()` while the server check refuses. The `jwt` callback now fills
    the id in instead.
  - The old `lockAccountForBalanceWrite` reads `openingBalance` with
    `$queryRaw`; on a `numeric` column that is expected to come back as a
    `Decimal`, and the old `+` would concatenate (100 + 50 → 10050). Expected
    from Prisma's raw-query type mapping, not checked; step 0 of the rollout
    makes it harmless either way.
  - Account balances have no upper bound in the validators, so a value past
    `DECIMAL(14,2)` would answer 500; the spec adds a cap.
- Accounts the old code creates between the `prod` migration and the merge
  would have had no household; the spec gives the column a temporary default
  of the household's literal id.

- The whole-branch review (`task-reviewer-capable`) asked for changes, all
  applied:
  - The migration checks rounded both sides, so they could not see a stored
    amount with digits below the cent (nothing rounds `amount` on write). A
    pre-migration count of such rows now has to be 0, or the migration stops.
  - The household record still said everyone signs in again; it now matches
    the spec.
  - next-auth 4 sends an `AccessDenied` refusal to its error page, not the
    sign-in page: the spec sets `pages.error`.
  - The CSV formula guard would quote a negative balance written as a string;
    money gets its own cell type.
  - The household join now covers a user row with no household and requires
    an allowed email; deleting a member row would cascade to their
    transactions, so it is ruled out until `Restrict`.
  - The transaction lock locks the row by id, then checks the household in a
    second statement. A join with `FOR UPDATE OF t`, and the `IN` subquery
    tried first in the fix round, are both expected to answer 404 to an edit
    racing a move, because Postgres re-checks against the old account row
    (reasoned, not run; issue 6 exercises it on `nonprod`).

## Still open

- Vlad's approval of the spec (issue 5's last criterion).
- Whether the old typed Prisma client reads `numeric` into `Float` fields:
  rollout step 2, on `nonprod`, during issue 6.
- Whether Starter takes a backup on demand (`docs/backups.md`), needed right
  before the migration.
- Signed-in browser checks of issues 2–4 (`docs/browser-checks.md`).
- Whether the parked account-delete race moves into scope now that two people
  write to the same accounts (Vlad's call).
