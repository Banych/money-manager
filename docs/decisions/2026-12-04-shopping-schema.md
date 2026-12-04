# Shopping list, receipts and price history: the data shape

Date: 2026-12-04. Decided by Vlad in the brainstorm of 2026-12-03/04 (job 2
of `docs/family-plan.md`, Family M2: trial); spec
`docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`.

## Context

The household wants one shared shopping list whose purchases become
transactions and build a price history per product, compared across brands
and shops, with recipes pointing at the same products later. No shopping or
product table existed.

## Options

Common to all: the list, trips and prices belong to the household; a trip
pays through one expense transaction; prices are copied from the receipt
later and are optional per line.

- **Products as records** (category → kind → product with brand and free
  name), purchase lines pointing at a product.
- **Kind plus typed text**: no product table, brand and name typed on each
  line. Typos split products; fixing that later is a data migration.
- **Products with free tags** for variants.

## Decision

Products as records, with free tags added (Vlad picked the first and third
together). Purchase lines live on a separate trip record linked to one
transaction (Vlad), not on the transaction itself. Every table of the spec
ships in one additive migration (`20261204120000_shopping_list`), so later
slices add no tables except the recipe link.

Made while building (recorded in the plan's ledger):

- Name uniqueness is case-insensitive through SQL-only expression indexes.
- `clientId` (offline resends) is unique per household, not globally.
- A category or product still in use cannot be deleted (`RESTRICT` on
  delete); Prisma's default for an optional relation would have unlinked
  it instead.

## Consequences

- Applied to `nonprod` on 2026-12-04. `prod` needs it by hand (CLAUDE.md
  steps) before the PR that needs it merges.
- A `migrate dev` or a schema-to-database diff would drop the expression
  indexes; the project runs neither.
- Splitting one product into variants later, or merging two, is a data
  change on `PurchaseLine.productId`, not a schema change.
