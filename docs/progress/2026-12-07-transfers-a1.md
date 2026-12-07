# Transfers A1 (table and exclusions), 2026-12-07

Branch `feat/transfers-schema`, Tasks 1–4 of
`docs/superpowers/plans/2026-12-07-transfers.md`. Vlad approved the spec's
eight calls as written and split the plan's PR A in two (A1 here, A2 the
writes and routes).

## The migration on `nonprod`

`20261208120000_transfers`, applied from this worktree (`.env` → `nonprod`).

`node --env-file=.env scripts/migration-checks/20261208120000_transfers.cjs before`:

```
Transfer: not there yet, as expected
```

`yarn prisma migrate status` (exit 1 while pending, as expected): only
`20261208120000_transfers` listed as not yet applied.

`yarn prisma migrate deploy`: "Applying migration `20261208120000_transfers`
… All migrations have been successfully applied."

`… after`:

```
transfers: 0 unique indexes: 2 foreign keys: {
  Transfer_householdId_fkey: 'CASCADE',
  Transfer_userId_fkey: 'CASCADE',
  Transfer_outId_fkey: 'SET NULL',
  Transfer_inId_fkey: 'SET NULL'
}
```

`… before` again (the negative case: the check must refuse now), exit 1:

```
Transfer already exists: already applied?
Check failed.
```

## The new filters against a real database

A read-only script (one `SET TRANSACTION READ ONLY` transaction, not kept)
ran the A1 query shapes on `nonprod` with the generated client: `count`
with `notTransferSide`, with `{ NOT: notTransferSide }` and with
`notTransferInSide`, a `groupBy` with the pair, and `findMany` with the
list's `transferOut`/`transferIn` include. All ran (Prisma 6.19.3 accepts
`{ is: null }` on the two one-to-one back relations):

```
{"all":37,"plain":37,"sides":0,"notIn":37,"groups":8,"sample":[{"id":"cmx8q9def003rs6mrvsfa79qt","transferOut":null,"transferIn":null},{"id":"cmx8qasuw005bs6mre88yemv8","transferOut":null,"transferIn":null}]}
```

37 entries, all plain, no sides: no transfer can be written before A2, so
the positive case (a side left out) is A2's real run (plan Task 8 Step 5).

## For A2

From the security review of A1: the schema does not tie a `Transfer`'s two
sides, or either side, to `Transfer.householdId`, and the list's include
reads the other side's account name without a household filter. A2's writes
must resolve both accounts under the session's household (404 otherwise),
take `householdId` from the session, create both sides in the same
`db.$transaction`, and never move a side out of the household. Not
reachable in A1: nothing writes `Transfer` rows.

Home's `excludeTransfers: true` (`src/app/dashboard/page.tsx`) has no test:
Vitest cannot load the page. The option itself is tested in
`transactions.days.test.ts`.
