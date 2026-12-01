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

## Still open

- Vlad's approval of the spec (issue 5's last criterion).
- Whether the old typed Prisma client reads `numeric` into `Float` fields:
  rollout step 2, on `nonprod`, during issue 6.
- Whether Starter takes a backup on demand (`docs/backups.md`), needed right
  before the migration.
- Signed-in browser checks of issues 2–4 (`docs/browser-checks.md`).
