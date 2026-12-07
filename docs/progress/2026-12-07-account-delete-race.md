# Account delete race, run on nonprod (2026-12-07)

The parked account-delete race (account delete against a concurrent
transaction edit, and its zero check outside a transaction) was fixed on
`fix/auth-and-delete-race` with `lockAccountForDelete()`. This is the run
that showed the old flow deadlocking and the new one not, against `nonprod`,
from that branch's worktree with `.env` linked.

## What ran

Three scenarios, each on a throwaway account named "… (race check)", all
deleted at the end (`leftover: 0`):

- **S0, the old delete** (`findUnique` zero check, then a plain
  `financialAccount.delete`), started 300 ms after an edit. The edit takes the
  entry's row (`lockTransactionForWrite()`), pauses 1.5 s, then recomputes
  the account (`recomputeAccountBalance()`). Balance zero (+5, −5).
- **S1, the new delete** (`lockAccountForDelete()` in `db.$transaction`)
  against the same edit.
- **S2, the new delete**, started 300 ms after a create. The create holds
  `lockAccountForBalanceWrite()`, inserts +5, pauses 1.5 s and recomputes.

## Output

```text
S0: edit P2010 Raw query failed. Code: 40P01. ERROR: deadlock detected …
    old delete: deleted
S1: edit ok / deleted
S2: create ok / 409 5
cleanup: 1 of 3 left to delete (S0's and S1's were deleted by the run)
leftover: 0
```

## Not covered

Two cases were reasoned in the branch review, not run:

- a move into the account, followed by an edit of the moved entry;
- an entry created and then edited between the delete's two lock statements, with the balance at zero.

The second can still end in 40P01, in a narrow window; it is parked.

## The script

Run from a worktree root as `node race.cjs`. It resolves `jiti` from the
worktree and refuses any database whose fingerprint is not a `nonprod`
one, through `nonprodUrl()`.

```js
const fs = require('node:fs');
const path = require('node:path');
const { createJiti } = require(
  require('node:module')
    .createRequire(process.cwd() + '/x.cjs')
    .resolve('jiti')
);
const root = process.cwd();
const jiti = createJiti(path.join(root, 'x.cjs'), {
  alias: { '@': path.join(root, 'src') },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { nonprodUrl } = await jiti.import('@/lib/seed/guard');
  const datasourceUrl = nonprodUrl({
    envText: fs.readFileSync(path.join(root, '.env'), 'utf8'),
    env: process.env,
  });
  const { PrismaClient } = await jiti.import('@/generated/prisma');
  const b = await jiti.import('@/lib/transactions/balance');
  const db = new PrismaClient({ datasourceUrl });
  const hh = (await db.household.findMany({ take: 1 }))[0].id;
  const user = (await db.user.findFirst({ where: { householdId: hh } })).id;
  const made = [];
  const account = async (name) => {
    const a = await db.financialAccount.create({
      data: {
        name: name + ' (race check)',
        currency: 'EUR',
        type: 'BANK_ACCOUNT',
        balance: 0,
        openingBalance: 0,
        householdId: hh,
        userId: user,
      },
    });
    made.push(a.id);
    return a.id;
  };
  const entry = (accountId, type, amount) =>
    db.transaction.create({
      data: {
        accountId,
        userId: user,
        type,
        amount,
        date: new Date(Date.now() - 60000),
      },
    });
  const out = {};
  const opts = { timeout: 15000, maxWait: 15000 };
  // An edit: transaction row first, a pause, then the account.
  const edit = (txId, accountId) =>
    db
      .$transaction(async (tx) => {
        await b.lockTransactionForWrite(tx, txId, hh);
        await sleep(1500);
        await b.recomputeAccountBalance(tx, accountId, hh);
        return 'edit ok';
      }, opts)
      .catch(
        (e) => 'edit ' + (e.code || '') + ' ' + String(e.message).slice(0, 160)
      );
  try {
    // S0: the old delete (zero check, then a plain delete) beside an edit.
    {
      const a = await account('S0');
      const t1 = await entry(a, 'INCOME', 5);
      await entry(a, 'EXPENSE', 5);
      await b.recomputeAccountBalance(db, a, hh);
      const e = edit(t1.id, a);
      await sleep(300);
      const d = (async () => {
        const acc = await db.financialAccount.findUnique({ where: { id: a } });
        if (!acc.balance.isZero()) return '409';
        await db.financialAccount.delete({ where: { id: a } });
        return 'deleted';
      })().catch(
        (x) =>
          'old delete ' + (x.code || '') + ' ' + String(x.message).slice(-200)
      );
      out.S0 = await Promise.all([e, d]);
    }
    // S1: the new delete beside the same edit.
    {
      const a = await account('S1');
      const t1 = await entry(a, 'INCOME', 5);
      await entry(a, 'EXPENSE', 5);
      await b.recomputeAccountBalance(db, a, hh);
      const e = edit(t1.id, a);
      await sleep(300);
      const d = db
        .$transaction(async (tx) => {
          const bal = await b.lockAccountForDelete(tx, a);
          if (!bal) return '404';
          if (!bal.isZero()) return '409 ' + bal;
          await tx.financialAccount.delete({ where: { id: a } });
          return 'deleted';
        }, opts)
        .catch(
          (x) =>
            'new delete ' + (x.code || '') + ' ' + String(x.message).slice(-200)
        );
      out.S1 = await Promise.all([e, d]);
    }
    // S2: a create holding the account lock, then the new delete.
    {
      const a = await account('S2');
      const c = db
        .$transaction(async (tx) => {
          await b.lockAccountForBalanceWrite(tx, a, hh);
          await tx.transaction.create({
            data: {
              accountId: a,
              userId: user,
              type: 'INCOME',
              amount: 5,
              date: new Date(Date.now() - 60000),
            },
          });
          await sleep(1500);
          await b.recomputeAccountBalance(tx, a, hh);
          return 'create ok';
        }, opts)
        .catch(
          (x) =>
            'create ' + (x.code || '') + ' ' + String(x.message).slice(-200)
        );
      await sleep(300);
      const d = db
        .$transaction(async (tx) => {
          const bal = await b.lockAccountForDelete(tx, a);
          if (!bal) return '404';
          if (!bal.isZero()) return '409 ' + bal;
          await tx.financialAccount.delete({ where: { id: a } });
          return 'deleted';
        }, opts)
        .catch(
          (x) =>
            'new delete ' + (x.code || '') + ' ' + String(x.message).slice(-200)
        );
      out.S2 = await Promise.all([c, d]);
    }
  } finally {
    const gone = await db.financialAccount.deleteMany({
      where: { id: { in: made } },
    });
    out.cleanup = gone.count + ' of ' + made.length + ' left to delete';
    out.leftover = await db.financialAccount.count({
      where: { name: { endsWith: '(race check)' } },
    });
    await db.$disconnect();
  }
  console.log(JSON.stringify(out, null, 1));
})().catch((e) => {
  console.error('FAILED', e.message);
  process.exit(1);
});
```
