# Drop the old receipt-line link (`PurchaseLine.listItemId`)

Date: 2026-12-06. Short design. Follows the recipes spec
(`docs/superpowers/specs/2026-12-04-recipes-design.md`, "Rows to receipt
line"), which decided the drop "once production runs the new code".

## Why

The recipes work turned the link between a list row and its receipt line
around: `ShoppingListItem.purchaseLineId` (many rows, one line) replaced
`PurchaseLine.listItemId` (one row, one line). The recipes migration
backfilled the new link, and since the merged-line PR nothing writes or reads
the old one. Production runs that code. The column, its unique index, its
foreign key and the two Prisma relations (`listItem` on the line,
`lineFromItem` on the row) are left over and mislead whoever reads the
schema.

## Goals

- The column, its unique index `PurchaseLine_listItemId_key` and its foreign
  key `PurchaseLine_listItemId_fkey` are gone from `prod` and `nonprod`,
  and the relations are gone from `prisma/schema.prisma`.
- No link is lost: before the drop, every line that still has a
  `listItemId` is also linked from that row's `purchaseLineId`.

## Non-goals and anti-goals

- No change to how trips, receipts or prices behave.
- Anti-goal: production running, even for a minute, code whose Prisma client
  expects a column the database no longer has.

## The constraint that shapes it

Prisma reads every scalar column a model declares when a query names no
`select` (its query carries `"$scalars": true`; Prisma's docs, checked
through Context7 on 2026-12-06). Production's current build declares
`listItemId`, so once the column is dropped every receipt-line query and
write without a `select` would fail with "column does not exist" until a
build without it deploys. `CLAUDE.md` already requires a migration to work
with both the old and the new code, and migrations reach `prod` before the
merge of the PR that carries them.

## Approaches

1. **One PR, migration run before its merge** (the usual flow). Breaks
   production between the migration and the deploy: the anti-goal. Rejected.
2. **One PR, migration run after its merge and deploy.** Works for the
   running code, but reverses the documented order, and
   `scripts/migrate-prod.sh` finds a migration's checks by comparing the
   branch with `origin/master`, so after the merge it would run none.
   Rejected.
3. **Two PRs: the schema first, then the drop** (chosen, Vlad 2026-12-06).
   The first removes the field and relations from `prisma/schema.prisma`
   only; the column stays in the database, nullable and unread, and the
   change deploys like any code. The second carries the migration that drops
   it, which Vlad runs on `prod` before that PR merges, when production's
   code no longer knows the column. Both steps follow the documented flow.

## Design

**First PR (schema only, no migration).**

- `prisma/schema.prisma`: remove `listItemId` and `listItem` from
  `PurchaseLine`, `lineFromItem` and its comment from `ShoppingListItem`.
- `yarn prisma generate`; `tsc` must pass with no other code change
  (`rg listItemId src` already finds no reader outside the generated
  client).
- Between the two PRs the migrations still create a column the schema does
  not declare. Nobody runs `migrate dev` here, so this drift is harmless,
  but the second PR should follow soon.

**Second PR (the drop).**

- A migration `<timestamp>_drop_purchase_line_list_item` that first refills
  any row whose `purchaseLineId` is still null from the old link (the
  recipes migration's backfill, rerun: a trip finished on `prod` between
  that migration and the recipes deploy was written by the old code, which
  set only `listItemId`; plan-checker finding, 2026-12-06), then drops the
  foreign key, the unique index and the column, in that order. The SQL is
  what `prisma migrate diff` gives between the two schema files (no
  database needed); hand-checked so that it touches nothing else (the
  `lower(name)` expression indexes in particular).
- A Vitest test reads the migration's SQL, as
  `src/tests/lib/recipes/migration.test.ts` does: it refills first, then
  drops exactly those three objects and nothing else.
- `scripts/migration-checks/<migration name>.cjs`, read-only in one
  transaction like the recipes one:
  - before: among lines with a `listItemId`, how many rows are unfilled
    (`purchaseLineId` null, which the migration refills) and how many
    conflict (`purchaseLineId` set to another line; expected 0, and a
    non-zero count stops the run, so Vlad does not type `deploy`);
  - after: the column, the index and the foreign key are absent (each
    expected 0), and the number of receipt lines, to compare with "before".
- Applied to `nonprod` first with `yarn prisma migrate deploy`, checks run
  there.

**Who it affects on `nonprod`.** `nonprod` is shared. Once the drop is
applied there, a checkout or preview whose client still declares the column
fails on receipt-line queries until its branch merges `master` with the
first PR. Before applying it, the other sessions working in
`.claude/worktrees/` are told.

**Docs.** `CLAUDE.md`'s Recipes paragraph stops mentioning the old column
in the second PR.

## Left to the builder

- The migration's timestamp and the check script's wording.
- Whether the "after" check also confirms `ShoppingListItem.purchaseLineId`
  still has its foreign key (a cheap extra; builder's call).
