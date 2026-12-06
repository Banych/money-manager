# Drop the old receipt-line link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove `PurchaseLine.listItemId` (column, unique index, foreign
key) and its two Prisma relations without production ever running a client
that expects a missing column, and without losing a link.

**Architecture:** Two PRs. PR 1 edits `prisma/schema.prisma` only and
deploys; PR 2 adds the migration (refill any missing new-style link, then
drop), its SQL test and its `migrate-prod.sh` checks, and Vlad applies it
to `prod` before PR 2 merges.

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
  `scripts/migration-checks/20261205120000_recipes.cjs` is, and filter
  catalogue lookups by `current_schema()`.
- The check script's file name equals the migration folder name, or
  `migrate-prod.sh` does not find it.
- Prettier has no parser for `.prisma` files: the schema is checked with
  `yarn prisma format` and an empty `git diff`, never with Prettier.

## Review Focus

- A trip finished on `prod` after the recipes migration ran but before the
  recipes code deployed has `listItemId` set and its row's
  `purchaseLineId` null: the migration refills it before dropping
  (plan-checker finding, 2026-12-06).
- A line whose list row was deleted has `listItemId` null (the old key was
  `ON DELETE SET NULL`): not a mismatch; checks count only non-null links.
- `prisma migrate diff` could emit statements beyond the three drops (drift
  in other models): the SQL test fails on any other `DROP`, `ALTER COLUMN`,
  `RENAME` or `CREATE`.
- Other sessions' checkouts on `nonprod`: their client still declares the
  column after the drop; they are told before Task 3's apply.
- A check that passes without seeing the column: "before" fails if the
  column is already gone; lookups use the exact quoted names.

---

## Task 0: Install what the lockfile pins

The main checkout's `node_modules` has Prisma 6.9.0 while `yarn.lock` pins
6.19.3 (CI's version), and worktrees share it through their symlink.

- [ ] **Step 1:** Message the session in `.claude/worktrees/` (`ListAgents`)
      that the shared `node_modules` moves to Prisma 6.19.3 and that it should
      run `yarn prisma generate` in its worktree afterwards.
- [ ] **Step 2:** In the main checkout, `yarn install --frozen-lockfile`.
      Expected: exit 0; `yarn prisma --version` shows 6.19.3.

## PR 1: the schema stops declaring the old link

### Task 1: Remove the field and relations

**Files:**

- Modify: `prisma/schema.prisma` (in `ShoppingListItem` the comment "The
  old one-row link…" and `lineFromItem`; in `PurchaseLine` `listItemId`
  and `listItem`)

**Interfaces:**

- Produces: a generated client whose `PurchaseLine` has no `listItemId`
  and `ShoppingListItem` no `lineFromItem`.

- [ ] **Step 1:** Delete the four lines. No migration folder.
- [ ] **Step 2:** `yarn prisma format`, then `git diff prisma/schema.prisma`.
      Expected: exactly 4 `-` lines and no `+` lines. Anything else means the
      formatter rewrote something: stop and look.
- [ ] **Step 3:** `yarn prisma generate`. Expected: "Generated Prisma Client".
- [ ] **Step 4:** Search for readers:
      `rg -n "listItemId|lineFromItem" src prisma/schema.prisma --glob '!src/generated/**'`.
      Expected: only `src/tests/lib/recipes/migration.test.ts`, which reads
      the old migration's SQL text.
- [ ] **Step 5:** In parallel `yarn lint`, `yarn test` and `yarn -s prettier --check` on the spec and this plan; then `yarn type-check`, then `yarn build`. Expected: each
      exits 0; record test counts.
- [ ] **Step 6:** Commit
      `refactor(prisma): stop declaring the old receipt-line link`.

No new test: nothing behaves differently; `tsc` over every query is the
check. Then: whole-branch review (`task-reviewer-capable`), PR text for
Vlad, merge on his go, confirm the production deployment of the merge commit.

## PR 2: the migration drops it

Branch cut from `origin/master` after PR 1 merged.

### Task 2: The migration and its SQL test

**Files:**

- Create: `prisma/migrations/20261206120000_drop_purchase_line_list_item/migration.sql`
- Test: `src/tests/lib/shopping/drop-list-item-migration.test.ts`

- [ ] **Step 1: Write the failing test**, reading that file:
  - `it('refills a missing receipt link before dropping the old one')`:
    matches
    `/UPDATE "ShoppingListItem"[\s\S]*SET "purchaseLineId"[\s\S]*"listItemId"[\s\S]*"purchaseLineId" IS NULL/`,
    and the `UPDATE` comes before the first `DROP` (compare `indexOf`).
  - `it("drops the old link's foreign key, index and column")`:
    `/DROP CONSTRAINT "PurchaseLine_listItemId_fkey"/`,
    `/DROP INDEX "PurchaseLine_listItemId_key"/`,
    `/ALTER TABLE "PurchaseLine" DROP COLUMN\s+"listItemId"/`.
  - `it('drops nothing else')`: exactly 3 matches of `/\bDROP\b/g` (no
    `i` flag, so `-- Drop…` comments do not count); no `/ALTER COLUMN|RENAME/i` and no `/^\s*CREATE/m`; no `/lower\(/`.
  - `it('holds only SQL')`: starts with `--`, `UPDATE` or `ALTER`; no
    `/yarn run|Environment variables loaded|Warnings/`.
- [ ] **Step 2:** `yarn test src/tests/lib/shopping/drop-list-item-migration.test.ts`.
      Expected: FAIL (file not found).
- [ ] **Step 3:** Save the schema from before PR 1:
      `git show <PR 1 merge sha>^1:prisma/schema.prisma > <scratchpad>/before.prisma`,
      and check it still has `listItemId`. Generate the drops with
      `yarn -s prisma migrate diff --script` from that file to
      `prisma/schema.prisma`, both as schema files, no database (flag names
      from `yarn prisma migrate diff --help`). Put above them, under a comment
      that is exactly `-- Refill`:
      `UPDATE "ShoppingListItem" li SET "purchaseLineId" = pl."id" FROM "PurchaseLine" pl WHERE pl."listItemId" = li."id" AND li."purchaseLineId" IS NULL AND li."householdId" = pl."householdId" AND li."tripId" = pl."tripId";`
      Hand-check the file holds nothing else.
- [ ] **Step 4:** Re-run the test. Expected: PASS, 4 tests.
- [ ] **Step 5:** Commit `feat(prisma): drop the old receipt-line link`.

### Task 3: The checks, `nonprod` and docs

**Files:**

- Create: `scripts/migration-checks/20261206120000_drop_purchase_line_list_item.cjs`
- Modify: `scripts/migration-checks/20261205120000_recipes.cjs` (header
  line: valid only before `20261206120000_drop_purchase_line_list_item`, which drops the column it reads)
- Modify: `CLAUDE.md` (Recipes: drop "`PurchaseLine.listItemId` (relation
  `lineFromItem` on the row) is no longer written or read; a later PR drops
  that column." and "backfilled from `PurchaseLine.listItemId` and")

- [ ] **Step 1:** The script, shaped like the recipes one:
  - before: fail (exit 1) if `information_schema.columns` has no
    `PurchaseLine`.`listItemId` in `current_schema()`. Print, among lines
    with a non-null `listItemId` joined to their row: `unfilled` (row's
    `purchaseLineId` null; the migration refills these) and `conflicting`
    (row's `purchaseLineId` set to another line). Print the receipt-line
    count. Pass only on 0 conflicting.
  - after: the column, `PurchaseLine_listItemId_key` (`pg_indexes`,
    `schemaname = current_schema()`) and `PurchaseLine_listItemId_fkey`
    (`information_schema.table_constraints`) each count 0;
    `ShoppingListItem_purchaseLineId_fkey` counts 1; print the receipt-line
    count, to compare with "before".
  - both phases: print the number of rows with a non-null
    `purchaseLineId`; "after" should equal "before" plus "unfilled".
  - every catalogue lookup (`information_schema.columns`,
    `information_schema.table_constraints`, `pg_indexes`) filters by
    `current_schema()`.
- [ ] **Step 2:** Message the other sessions (`ListAgents`) that `nonprod`
      loses the column and their branches need `master` with PR 1.
- [ ] **Step 3:** On `nonprod`, with `node --env-file=.env`: the script
      with `before` (expected: 0 conflicting, exit 0);
      `yarn prisma migrate deploy` (expected: applies `20261206120000_drop_purchase_line_list_item` only); the
      script with `after` (expected: 0, 0, 0, 1, same line count, exit 0).
- [ ] **Step 4:** Edit `CLAUDE.md` and the recipes script's header. In
      parallel `yarn lint`, `yarn test` (with the new test) and
      `yarn -s prettier --check` on both `.cjs` files, `CLAUDE.md` and the
      migration test (CI's `format:check` covers `.cjs`; the pre-commit hook
      does not); then `yarn type-check`, then `yarn build`.
- [ ] **Step 5:** Commit `chore(prisma): add checks for the link drop` and
      `docs: stop mentioning the old receipt-line link`.

Then: whole-branch review, PR text for Vlad; Vlad runs
`scripts/migrate-prod.sh` from this branch and types `deploy` only if it
lists `20261206120000_drop_purchase_line_list_item` alone; merge on his go.
