# Drop the old receipt-line link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove `PurchaseLine.listItemId` (column, unique index, foreign
key) and its two Prisma relations without production ever running a client
that expects a missing column.

**Architecture:** Two PRs. PR 1 edits `prisma/schema.prisma` only and
deploys; PR 2 adds the dropping migration, its SQL test and its
`migrate-prod.sh` checks, and Vlad applies it to `prod` before PR 2 merges.

**Tech Stack:** Prisma 6 on Postgres, Vitest, Node CommonJS check scripts.

**Spec:** `docs/superpowers/specs/2026-12-06-drop-purchase-line-list-item-design.md`

## Global Constraints

- PR 2 is not opened for review until PR 1 is merged and Vercel shows its
  merge commit deployed to production.
- Nothing runs against `prod` from this session; Vlad runs
  `scripts/migrate-prod.sh` himself.
- The migration drops exactly `PurchaseLine_listItemId_fkey`,
  `PurchaseLine_listItemId_key` and the column `"listItemId"`; the
  `lower(name)` expression indexes stay.
- Checks are read-only, in one transaction (`SET TRANSACTION READ ONLY`), as
  `scripts/migration-checks/20261205120000_recipes.cjs` is.
- The check script's file name equals the migration folder name, or
  `migrate-prod.sh` does not find it.

## Review Focus

- A line whose list row was deleted has `listItemId` null (the old key was
  `ON DELETE SET NULL`): not a mismatch; the "before" check counts only
  non-null links.
- `prisma migrate diff` between schema files could emit statements beyond
  the three drops (drift in other models): the SQL test fails on any other
  `DROP`, `ALTER COLUMN` or `CREATE`.
- Other sessions' checkouts on `nonprod`: their client still declares the
  column after the drop; they are told before Task 3's apply.
- A check that prints and passes even when it could not see the column
  (wrong table casing): "after" queries `information_schema` with the exact
  quoted names, and "before" fails loudly if the column is already gone.
- A preview of PR 1 runs against `nonprod` with the column still there:
  harmless, since the client stops selecting it.

---

## PR 1: the schema stops declaring the old link

### Task 1: Remove the field and relations

**Files:**

- Modify: `prisma/schema.prisma` (`ShoppingListItem`: the comment
  "The old one-row link…" and `lineFromItem`; `PurchaseLine`:
  `listItemId` and `listItem`)

**Interfaces:**

- Produces: a generated client whose `PurchaseLine` has no `listItemId`
  and `ShoppingListItem` no `lineFromItem`.

- [ ] **Step 1:** Delete the four lines. No migration folder.
- [ ] **Step 2:** `yarn prisma generate`. Expected: "Generated Prisma Client".
- [ ] **Step 3:** `rg -n "listItemId|lineFromItem" src prisma/schema.prisma
--glob '!src/generated/**'`. Expected: only
      `src/tests/lib/recipes/migration.test.ts` (it reads the old migration's
      SQL text).
- [ ] **Step 4:** In parallel `yarn lint`, `yarn -s prettier --check
prisma/schema.prisma <spec> <plan>`, `yarn test`; then `yarn type-check`,
      then `yarn build`. Expected: each exits 0; record test counts.
- [ ] **Step 5:** Commit `refactor(prisma): stop declaring the old receipt-line link`.

No new test: nothing behaves differently; `tsc` over every query is the check.
Then: whole-branch review (`task-reviewer-capable`), PR text for Vlad,
merge on his go, confirm the production deployment of the merge commit.

## PR 2: the migration drops it

Branch cut from `origin/master` after PR 1 merged.

### Task 2: The migration and its SQL test

**Files:**

- Create: `prisma/migrations/20261206120000_drop_purchase_line_list_item/migration.sql`
- Test: `src/tests/lib/shopping/drop-list-item-migration.test.ts`

- [ ] **Step 1: Write the failing test**, reading that file:
  - `it('drops the old link's foreign key, index and column')`:
    `/DROP CONSTRAINT "PurchaseLine_listItemId_fkey"/`,
    `/DROP INDEX "PurchaseLine_listItemId_key"/`,
    `/ALTER TABLE "PurchaseLine" DROP COLUMN "listItemId"/`.
  - `it('drops nothing else')`: exactly 3 matches of `/\bDROP\b/g`; no
    `/ALTER COLUMN|RENAME|CREATE/i`; no `/lower\(/`.
  - `it('holds only SQL')`: as in `src/tests/lib/recipes/migration.test.ts`.
- [ ] **Step 2:** `yarn test src/tests/lib/shopping/drop-list-item-migration.test.ts`.
      Expected: FAIL (file not found).
- [ ] **Step 3:** Generate the SQL with `yarn -s prisma migrate diff
--script` from PR 1's parent schema (`git show` into the scratchpad) to
      `prisma/schema.prisma`, both as schema files (no database; the flag names
      from `yarn prisma migrate diff --help`, which differ across Prisma 6
      versions), into the migration file; hand-check it holds only the three
      drops.
- [ ] **Step 4:** Re-run the test. Expected: PASS, 3 tests.
- [ ] **Step 5:** Commit `feat(prisma): drop the old receipt-line link`.

### Task 3: The checks, `nonprod` and docs

**Files:**

- Create: `scripts/migration-checks/20261206120000_drop_purchase_line_list_item.cjs`
- Modify: `CLAUDE.md` (Recipes: drop "`PurchaseLine.listItemId` (relation
  `lineFromItem` …) is no longer written or read; a later PR drops that
  column." and "backfilled from `PurchaseLine.listItemId` and")

- [ ] **Step 1:** The script, shaped like the recipes one:
  - before: fail (exit 1) if `information_schema.columns` has no
    `PurchaseLine`.`listItemId`; print lines with a non-null
    `listItemId`, and mismatches = those whose row
    (`ShoppingListItem.id = listItemId`) has
    `purchaseLineId IS DISTINCT FROM` the line id; print the receipt-line
    count; pass only on 0 mismatches.
  - after: the column, `PurchaseLine_listItemId_key` (`pg_indexes`) and
    `PurchaseLine_listItemId_fkey` (`information_schema.table_constraints`)
    each count 0; `ShoppingListItem_purchaseLineId_fkey` counts 1; print the
    receipt-line count.
- [ ] **Step 2:** Message the other sessions (`ListAgents`) that `nonprod`
      loses the column and their branches need `master` with PR 1.
- [ ] **Step 3:** On `nonprod`: `node --env-file=.env
scripts/migration-checks/20261206120000_drop_purchase_line_list_item.cjs before` (expected: 0 mismatches, exit
      0), `yarn prisma migrate deploy` (expected: applies 20261206120000_drop_purchase_line_list_item only), then
      `… after` (expected: 0, 0, 0, 1, same line count, exit 0).
- [ ] **Step 4:** Edit `CLAUDE.md`; checks as Task 1 Step 4 plus the new test.
- [ ] **Step 5:** Commit `chore(prisma): add checks for the link drop` and
      `docs: stop mentioning the old receipt-line link`.

Then: whole-branch review, PR text for Vlad; Vlad runs
`scripts/migrate-prod.sh` from this branch and types `deploy` only if it
lists 20261206120000_drop_purchase_line_list_item alone; merge on his go.
