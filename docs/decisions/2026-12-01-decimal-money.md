# Money is stored as DECIMAL(14,2), changed in place

Date: 2026-12-01. Decided by Vlad. Issue 5 of `docs/family-plan.md` (#40);
spec `docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`.
Follows the family plan's decision of 2026-11-11 to leave `Float` in the same
migration as the household.

## Context

`balance`, `openingBalance` and `amount` are `Float` (`double precision`).
Balances are kept to the cent by `roundToCents()`, and a migration on
2026-11-10 had to round stored balances because an account shown as 0.00
held `5.55e-17` and could not be deleted. The trial's success test compares
totals with the bank apps to the cent.

## Options

Common to both: amounts are exact to the cent, and sums run in the database.

- **`DECIMAL(14,2)`, changed in place** with `ALTER COLUMN … TYPE … USING
ROUND(x::numeric, 2)`. Same column names, one migration. Prisma returns
  `Prisma.Decimal`, so server code converts where it does arithmetic or hands
  values to the client.
- **Integer cents in new columns.** Exact JavaScript arithmetic, but two
  columns per value until a later drop, a trigger or second backfill for rows
  the old code writes while the migration waits for the merge, and every write
  site changes.

## Decision

`DECIMAL(14,2)`, changed in place. The API keeps sending JSON numbers: one
helper converts `Decimal` to a number at each boundary (API responses, props of
client components), so client code does not change.

## Consequences

- Unknown until issue 6 checks it on `nonprod`: whether the old Prisma client,
  which types these fields as `Float`, reads the `numeric` columns. If it does
  not, the likely fallback is to run the `prod` migration and the merge back to
  back, with the app down for those minutes; Vlad decides at that point.
- The old balance lock reads `openingBalance` with `$queryRaw`, which is
  expected to return `numeric` as a `Decimal`; the old recompute's `+` would
  then concatenate (100 + 50 → 10050) and store a wrong balance silently. Found
  by the spec's builder check. Vlad chose (2026-12-01) a small PR that converts the value with `Number(...)` on `master` before the migration; see the spec's rollout, step 0.
- The CSV export writes money with two decimals (`12.30`, not `12.3`).
- `Transaction.amount` was never rounded on write, so the migration's
  `ROUND(…, 2)` could move a stored value with digits below the cent. The
  migration checks count such rows first and stop if any exist.
- Going back to `Float` would be another in-place type change; nothing is
  lost by it, but nothing would make it worth doing.
