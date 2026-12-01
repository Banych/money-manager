# Session Log – 2026-12-01 (household migration and decimal money)

## Session Focus: issue 6, second PR

The one migration of issue 6 (#41) and the code decimal money needs, from the
household spec
(`docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`).
Household ownership (allowlist, `jwt` backfill, owner filters, author) comes in
later PRs; this one keeps filtering by `userId`. Written on the phone: no
database and no browser, so nothing here ran against `nonprod`.

## Issue 6 split (proposed and accepted 2026-12-01)

1. `Number()` on the raw `openingBalance` (#93, merged and deployed).
2. This PR: the migration, decimal money in code, the check script.
3. Allowlist at sign-in and revocation; security review.
4. Household ownership: `jwt` backfill, owner filters, row locks, author.
   Ends with `Closes #41`.
5. Later: rollout step 7 (`NOT NULL`, `Restrict`).

The decimal change cannot be split below ~45 files without a second `prod`
migration or a shim: once the schema says `Decimal`, `tsc` fails wherever
money is read until each place converts.

## What changed

- `prisma/schema.prisma` and
  `prisma/migrations/20261201173443_household_and_decimal_money/`. Household
  id `cu2agxpbni9x778g1knpdjepm`, name `Home`.
- `src/lib/money.ts`: `moneyToNumber`, `ZERO`, the recursive `toJsonMoney`
  and its `MoneyAsNumber<T>` type, `FinancialAccountJson`, `TransactionJson`.
- Server arithmetic in `Decimal`: `balance.ts`, `totals.ts`, the statistics
  route, the account `PUT` and the delete check (`isZero()`).
- Boundaries: every API route and every server page, modal and widget that
  passes money to a client; client components and hooks changed type names
  only.
- Validators: account balance within ±1,000,000,000; amounts at least 0.01.
- `src/lib/csv.ts`: a `Decimal` cell is written `toFixed(2)`, unguarded.
- `scripts/check-money-migration.cjs`, and its section in `docs/backups.md`.

## Calls made (reversible), and deviations from the spec

- The SQL came from `prisma migrate diff` between `master`'s and the branch's
  schema files, not `prisma migrate dev --create-only` against `nonprod`: no
  database connection, and no chance of `migrate dev` offering to reset a
  drifted `nonprod`. The reviewer re-ran the diff: same DDL as the file.
- The generated order would fail: `ADD COLUMN ... DEFAULT '<id>'` fills every
  existing account with the id at once, before any `Household` row exists, so
  the foreign key added later would reject them. The household row is
  inserted first.
- Check 3 sums `ROUND(amount::numeric, 2)` per row rather than rounding the
  float sum, so its text is identical before and after by construction.
  Check 2 (no digits below the cent) is what makes that equal to the stored
  sums.
- Amounts below 0.01 are rejected (400): rounding to cents would store them
  as 0.
- `roundToCents` stays in `balance.ts` (the spec left this open).
- One recursive `toJsonMoney` over a per-field `moneyToNumber`, so nested
  money cannot be missed at a boundary.

## Checks (branch `feat/household-decimal-migration`)

On `9a37bfd`, each run on its own:

- `yarn lint`: exit 0, 7 `no-console` warnings (as on `master`), 0 errors.
- `yarn format:check`, `yarn type-check`: exit 0.
- `yarn test`: 16 files, 202 tests passed, 0 failed.
- `yarn build`: exit 0.
- `node scripts/check-money-migration.cjs` exits 2 without a phase, and 1
  against an unreachable host.

Whole-branch `task-reviewer-capable` review: approved, no Critical or Important
findings. It swept every money read for a `Decimal` reaching a response or a
client prop and found none; lock order is unchanged. Two Minor findings: the
documented `diff` compared only the per-account lines, so changed row counts
would pass. The before-only check now runs after the compared block, and one
`sed` range covers counts, accounts and mismatches. The other, a redundant
`UPDATE` that states intent, was kept. It also noted no test covered the
statistics route; one was added.

## Still open

- On the PC, against `nonprod` (rollout steps 1–2), before the merge:
  - the check script `before`;
  - `yarn prisma migrate deploy`, which changes the schema under every
    worktree and preview;
  - the check script `after`, and the `diff` of the compared blocks;
  - `master`'s code against the new schema (rollout step 2);
  - this branch in the browser;
  - `prisma migrate diff --from-schema-datasource prisma/schema.prisma
--to-schema-datamodel prisma/schema.prisma` printing nothing (no drift).
- Not seen yet: whether `migrate deploy` runs the file as one transaction;
  whether the check script's SQL runs on both column types; whether real
  Prisma rows reach `toJsonMoney` as plain objects holding `Prisma.Decimal`.
- Then Vlad's steps 3–5 (`ALLOWED_EMAILS` waits for PR 3; backup; `prod`
  migration with the checks) and the merge.
