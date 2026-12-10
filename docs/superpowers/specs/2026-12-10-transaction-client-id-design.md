# Idempotent entry create: `Transaction.clientId`

Date: 2026-12-10. Status: **self-approved overnight** (night
20261210-002933-a99bada3), after an Opus review and the plan check. Vlad
reviews it in the morning; the migration reaches `prod` only when Vlad runs
`scripts/migrate-prod.sh` before merging.

Parking-lot row (2026-11-11, family gap audit): "No offline queue for money
entries: an entry submitted on a weak mobile signal is lost when the request
fails". This spec is the server half. The client half (the add form and the
"+" modal queueing an entry with no signal, as the shopping list does) is a
separate PR stacked on this one.

## Problem

A queued entry is resent when the first send got no answer. The first send
may have been saved anyway (the answer was lost, not the request). Today
`POST /api/transactions` would save it twice, and the account balance would
count it twice. The shopping list solved the same problem with a `clientId`
the phone makes once per write (`ShoppingListItem`, `ShoppingTrip`); entries
need the same.

## Decisions

1. **Column.** `Transaction.clientId String?`, unique per author:
   `@@unique([userId, clientId])` (index `Transaction_userId_clientId_key`).
   - Per author, not per household: `Transaction` has no `householdId`
     column (it belongs to the household through its account), and the id
     is made by one user's phone. A lookup by `(session user, clientId)`
     can only ever find that user's own entry, so a guessed id from another
     user can never return someone else's row. The lookup carries no
     household filter, unlike other owner filters: the author's own entries
     are all in the author's household (one `Home` row), so the author scope
     is the tighter one.
   - Postgres treats NULLs as distinct in a unique index, so every existing
     row (and every create without an id) stays valid.
   - Additive only (one nullable column, one index): the code on `master`
     keeps working against the migrated schema, as the migrate-prod rule
     requires.
2. **Validator.** `createTransactionValidator` takes an optional
   `clientId`, the shopping validator's own schema (1–64 characters,
   reused, not copied). That schema moves to
   `src/lib/validators/client-id.ts`: `shopping.validator.ts` already
   imports `transaction.validator.ts`, so importing it back would make the
   two modules import each other. Its importers
   (`shopping.validator.ts`, `recipe.validator.ts`) import it from there.
3. **Route.** `POST /api/transactions` with a `clientId`:
   - The session user already has an entry with that id (`findUnique` on
     `userId_clientId`, so the lookup is tied to the index) → **200** with the
     stored entry (`toJsonMoney`), nothing written, no balance recompute.
     The body is not compared with the stored entry: a resend is the same
     request, and an entry edited since then is answered as it is now.
   - Otherwise → the create as today (account lock, insert, recompute) with
     the id stored → **201**.
   - Two sends racing (both miss the first lookup): the unique index decides.
     The second insert waits on the first one's uncommitted index entry and
     fails with a unique violation (P2002) once it commits (the account lock
     only orders two sends to the same account). P2002 aborts that
     `db.$transaction`, so nothing of it is kept and no balance is
     recomputed. The route catches it **outside** the transaction, reads the
     entry by `(user, clientId)` again on `db` and answers 200 with it.
     Never inside: after a P2002 Postgres refuses every later statement of
     that transaction (CLAUDE.md, "Never recover from a unique violation
     inside `db.$transaction`"). A P2002 with no stored entry found is
     rethrown (500).
   - Without a `clientId`: unchanged (201, as today).
4. **What it does not cover.**
   - An entry deleted after it was saved, then resent from the queue, is
     created again (no tombstone). The window is the queue's retry delay
     while someone deletes that same entry on another device; accepted.
   - Transfers and trip finishes are not touched (trips have their own
     `clientId`; transfers are not queued).
   - The CSV export gets no column: the id is plumbing, not family data.
   - `clientId` now appears in every transaction JSON the API returns (lists
     select every scalar column), so the partner's browser sees the author's
     ids. Harmless: under the per-author key an id only ever finds its
     author's own rows.
   - **Requirement on the client PR:** one fresh `crypto.randomUUID()` (36
     characters) per submit, reused only for resends of that same submit. A
     resend is not compared with the stored entry, so an id reused for a
     different entry would drop that entry silently.
5. **Migration** `20261210120000_transaction_client_id`:

   ```sql
   ALTER TABLE "Transaction" ADD COLUMN "clientId" TEXT;
   CREATE UNIQUE INDEX "Transaction_userId_clientId_key"
     ON "Transaction"("userId", "clientId");
   ```

   The unique index is built without `CONCURRENTLY` (Prisma runs a migration
   in a transaction), so it blocks writes to `Transaction` while it builds:
   milliseconds at the family's row counts.

   With its checks, `scripts/migration-checks/20261210120000_transaction_client_id.cjs`
   (read-only, like the others): before, the column is absent; after, the
   column exists and `Transaction_userId_clientId_key` is a **unique** index
   on `("userId", "clientId")` (its `indexdef`). Rows with a `clientId` may
   appear once the new code runs, so neither check counts them.

## Acceptance criteria

- A create with a new `clientId` answers 201 and stores the id.
- A resend with the same `clientId` by the same user answers 200 with the
  stored entry, inserts nothing and recomputes no balance.
- A race whose insert hits P2002 answers 200 with the entry the other send
  stored, and the lookup runs after the failed transaction, not inside it.
- A `clientId` of 0 or more than 64 characters answers 400.
- The migration is additive; `yarn test`, lint, format, type-check and
  build pass.

## Deploy order

The new code needs the column for **every** `Transaction` query, not only
creates with an id: the regenerated client names `"clientId"` in every
read's column list and every create's `RETURNING`. Against a database
without it, every list, details page, export and create fails (Prisma
P2022). Old code ignores the column, so migrating first is always safe.

0. `nonprod` is migrated before this PR's preview or any local run of this
   branch is trusted (every preview and local run share it); until then the
   preview answers 500 on every money screen, and that is not a bug in the
   code.
1. Vlad applies the migration to `prod` (`scripts/migrate-prod.sh`) before
   merging this PR. Merging first takes down every money screen in
   production.
2. Merge. The client PR stacked on this one merges after it.
