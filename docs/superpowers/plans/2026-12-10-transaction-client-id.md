# Plan: idempotent entry create (`Transaction.clientId`)

Spec: `docs/superpowers/specs/2026-12-10-transaction-client-id-design.md`.
Branch `feat/transaction-client-id` from `master` `8b06092`. One task per
step below; capable-tier (`src/app/api/transactions/**`), so implemented in
the main session on Opus (ship profile), reviewed by
`task-reviewer-capable`.

## Task 1: shared clientId schema

- New `src/lib/validators/client-id.ts` exporting `clientId` (moved verbatim
  from `shopping.validator.ts`, with `CLIENT_ID_MESSAGE`).
- `shopping.validator.ts` and `recipe.validator.ts` import it from there;
  `shopping.validator.ts` no longer exports it.
- No behaviour change: `src/tests/lib/validators/shopping.validator.test.ts`
  and `recipe.validator.test.ts` pass unchanged.

## Task 2: schema, migration, checks

- `prisma/schema.prisma`, model `Transaction`: `clientId String?` with a
  comment (set by a phone that logged it offline; a resend is answered with
  the stored entry), and `@@unique([userId, clientId])`.
- `prisma/migrations/20261210120000_transaction_client_id/migration.sql`:
  the two statements in the spec, in Prisma's generated format
  (`-- AlterTable`, `-- CreateIndex`).
- `scripts/migration-checks/20261210120000_transaction_client_id.cjs`,
  shaped like `20261207120000_account_checks.cjs`: before, no
  `Transaction.clientId` column in `information_schema.columns`; after,
  the column, and `Transaction_userId_clientId_key` in `pg_indexes`.
- `yarn prisma generate` (no database).
- Acceptance: `yarn run type-check` exits 0.

## Task 3: validator

- `createTransactionValidator` gains `clientId: clientId.optional()`.
- Tests in `src/tests/lib/validators/transaction.validator.test.ts`: a
  64-character id passes and is kept; `''` and a 65-character id fail;
  omitted stays `undefined`.

## Task 4: the route

`src/app/api/transactions/route.ts` `POST`:

- After validation, with a `clientId`: `db.transaction.findUnique({ where:
{ userId_clientId: { userId: session.user.id, clientId } } })`; found →
  200 with `toJsonMoney(stored)`.
- The create stores `clientId` (it is in `transactionData` through the
  spread).
- Wrap the `db.$transaction` call: on `isUniqueViolation(error)` (from
  `@/lib/shopping/errors`) with a `clientId`, read again with the same
  `findUnique` on `db` (outside the transaction); found → 200, else rethrow.
- Tests in `src/tests/api/transactions.route.test.ts` (`db` mock gains
  `transaction.findUnique`):
  1. a new `clientId`: 201, `create` data carries it, `findUnique` asked
     with `{ userId: 'user-1', clientId }`;
  2. a stored one: 200 with the stored entry (amount as a number), no
     `create`, no lock, no recompute;
  3. `create` rejects with a `Prisma.PrismaClientKnownRequestError` code
     P2002, then `findUnique` finds the entry: 200 with it, `findUnique`
     called twice, the second after `create` (invocation order);
  4. P2002 with nothing found on the re-read: 500;
  5. without a `clientId`: no `findUnique` call (today's tests keep
     passing).

The fake transaction client stays `{ transaction: { create } }`, with no
`findUnique`: a re-read inside the failed transaction must fail test 3. On
the P2002 path assert `db`'s `findUnique` ran twice, the second after
`create`, and `recomputeAccountBalance` was not called. Test 4 also asserts
the re-read (two calls), so it fails before the change (plan check, defect
1), and spies on `console.error`.

## Task 5: docs

- CLAUDE.md, "Data": `POST /api/transactions` takes `clientId` (per author,
  where shopping's is per household), the deploy order (column needed by
  every read).
- `docs/parking-lot.md`, the money-entry queue row: the server half is on
  this branch.

## Acceptance commands

Run separately: `yarn run lint`, `yarn run format:check`, `yarn run
type-check`, `yarn test`, then `yarn run build` (after type-check, not
beside it).

## Then

Whole-branch review (`task-reviewer-capable`) and a `security-reviewer` pass
(untrusted input reaching a query), in parallel. Apply the migration to
`nonprod` (plain `yarn prisma migrate deploy`) before any preview or smoke
check is read. If the guard refuses it, log it and say in the PR body and
the report that the preview answers 500 until it is applied. Draft PR.
