import { PrismaClient, Prisma, TransactionType } from '@/generated/prisma';
import {
  toTransferJson,
  transferInclude,
  type TransferJson,
} from '@/lib/queries/transfers';
import {
  lockAccountForBalanceWrite,
  lockTransactionForWrite,
  recomputeAccountBalance,
  roundToCents,
} from '@/lib/transactions/balance';
import type {
  CreateTransferInput,
  EditTransferInput,
} from '@/lib/validators/transfer.validator';

/**
 * Transfer writes (transfers spec, API). Lock order on every one: the side
 * rows by id, then the `Transfer` row, then the accounts by id. The account
 * delete is the one path in another order (its entries, the account, then
 * any `Transfer` row through the SetNull cascade); that is safe only
 * because every writer of a `Transfer` row holds its sides first, so never
 * lock a `Transfer` row without its sides already held. A create inserts a
 * `Transfer` only with the two sides its own transaction just created.
 */

/** The transfer or an account it names is not the household's: 404. */
export class TransferNotFoundError extends Error {
  constructor(message = 'Transfer not found') {
    super(message);
    this.name = 'TransferNotFoundError';
  }
}

/** A well-formed request the accounts' currencies do not allow: 400. */
export class TransferInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransferInvalidError';
  }
}

/** A side went away between the read and its lock (an account delete): 409. */
export class TransferChangedError extends Error {
  constructor() {
    super('TransferChanged');
    this.name = 'TransferChangedError';
  }
}

type Db = Pick<PrismaClient, '$transaction'>;
type Tx = Prisma.TransactionClient;

const SAME_AMOUNT =
  'Both sides of a transfer in one currency move the same amount';

const sortedUnique = (ids: string[]) => [...new Set(ids)].sort();

/** Lock the accounts in id order, then read their currencies under the locks. */
async function lockAccounts(
  tx: Tx,
  ids: string[],
  householdId: string
): Promise<Map<string, string>> {
  const sorted = sortedUnique(ids);
  for (const id of sorted) {
    if (!(await lockAccountForBalanceWrite(tx, id, householdId))) {
      throw new TransferNotFoundError('Account not found');
    }
  }
  const accounts = await tx.financialAccount.findMany({
    where: { id: { in: sorted }, householdId },
    select: { id: true, currency: true },
  });
  return new Map(accounts.map((account) => [account.id, account.currency]));
}

export async function createTransfer(
  db: Db,
  args: { householdId: string; userId: string; input: CreateTransferInput }
): Promise<TransferJson> {
  const { householdId, userId, input } = args;
  return db.$transaction(async (tx) => {
    const currencies = await lockAccounts(
      tx,
      [input.fromAccountId, input.toAccountId],
      householdId
    );
    const fromCurrency = currencies.get(input.fromAccountId);
    const toCurrency = currencies.get(input.toAccountId);
    if (!fromCurrency || !toCurrency) {
      throw new TransferNotFoundError('Account not found');
    }

    const amount = roundToCents(input.amount);
    let received: number;
    if (fromCurrency === toCurrency) {
      if (
        input.receivedAmount !== undefined &&
        roundToCents(input.receivedAmount) !== amount
      ) {
        throw new TransferInvalidError(SAME_AMOUNT);
      }
      received = amount;
    } else {
      if (input.receivedAmount === undefined) {
        throw new TransferInvalidError(
          `Type the amount received in ${toCurrency}`
        );
      }
      received = roundToCents(input.receivedAmount);
    }

    const side = {
      category: null,
      description: input.description ?? null,
      date: new Date(input.date),
      userId,
    };
    const out = await tx.transaction.create({
      data: {
        amount,
        type: TransactionType.EXPENSE,
        ...side,
        accountId: input.fromAccountId,
        // On this side only: an id is unique per author.
        clientId: input.clientId,
      },
      select: { id: true },
    });
    const inSide = await tx.transaction.create({
      data: {
        amount: received,
        type: TransactionType.INCOME,
        ...side,
        accountId: input.toAccountId,
      },
      select: { id: true },
    });
    const transfer = await tx.transfer.create({
      data: { householdId, userId, outId: out.id, inId: inSide.id },
      include: transferInclude,
    });
    for (const accountId of sortedUnique([
      input.fromAccountId,
      input.toAccountId,
    ])) {
      await recomputeAccountBalance(tx, accountId, householdId);
    }
    return toTransferJson(transfer) as TransferJson;
  });
}

interface LockedTransfer {
  outId: string | null;
  inId: string | null;
  /** Each locked side's account. */
  accountOf: Map<string, string>;
}

/**
 * Read the household's transfer unlocked, lock its sides by id, then lock
 * the `Transfer` row and check it still names exactly the sides held: a
 * side deleted meanwhile (an account delete won the race) has set its key
 * to null, which is a {@link TransferChangedError}; the row itself gone (a
 * concurrent delete won) is a {@link TransferNotFoundError}.
 */
async function lockTransfer(
  tx: Tx,
  id: string,
  householdId: string
): Promise<LockedTransfer> {
  const read = await tx.transfer.findFirst({
    where: { id, householdId },
    select: { outId: true, inId: true },
  });
  if (!read) throw new TransferNotFoundError();

  const accountOf = new Map<string, string>();
  const sideIds = [read.outId, read.inId].filter(
    (sideId): sideId is string => sideId !== null
  );
  for (const sideId of sideIds.sort()) {
    const row = await lockTransactionForWrite(tx, sideId, householdId);
    if (row) accountOf.set(row.id, row.accountId);
  }

  const rows = await tx.$queryRaw<
    { outId: string | null; inId: string | null }[]
  >`SELECT "outId", "inId" FROM "Transfer" WHERE "id" = ${id} FOR UPDATE`;
  const locked = rows[0];
  if (!locked) throw new TransferNotFoundError();
  if (locked.outId !== read.outId || locked.inId !== read.inId) {
    throw new TransferChangedError();
  }
  for (const sideId of sideIds) {
    if (!accountOf.has(sideId)) throw new TransferChangedError();
  }
  return { outId: locked.outId, inId: locked.inId, accountOf };
}

export async function updateTransfer(
  db: Db,
  args: { householdId: string; id: string; input: EditTransferInput }
): Promise<TransferJson> {
  const { householdId, id, input } = args;
  return db.$transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id, householdId);
    const accountIds = sortedUnique([...transfer.accountOf.values()]);
    const currencies = await lockAccounts(tx, accountIds, householdId);

    const amount =
      input.amount === undefined ? undefined : roundToCents(input.amount);
    const received =
      input.receivedAmount === undefined
        ? undefined
        : roundToCents(input.receivedAmount);
    let outAmount: number | undefined;
    let inAmount: number | undefined;
    if (transfer.outId && transfer.inId) {
      const fromCurrency = currencies.get(
        transfer.accountOf.get(transfer.outId) as string
      );
      const toCurrency = currencies.get(
        transfer.accountOf.get(transfer.inId) as string
      );
      if (fromCurrency === toCurrency) {
        // One currency moves one amount: either field sets both sides.
        if (
          received !== undefined &&
          amount !== undefined &&
          received !== amount
        ) {
          throw new TransferInvalidError(SAME_AMOUNT);
        }
        outAmount = inAmount = amount ?? received;
      } else {
        outAmount = amount;
        inAmount = received;
      }
    } else {
      // A half transfer: the other side's account is gone.
      if (received !== undefined) {
        throw new TransferInvalidError(
          'The other side of this transfer is gone'
        );
      }
      outAmount = inAmount = amount;
    }

    const shared = {
      date: input.date ? new Date(input.date) : undefined,
      description: input.description,
    };
    if (transfer.outId) {
      await tx.transaction.update({
        where: { id: transfer.outId },
        data: { amount: outAmount, ...shared },
      });
    }
    if (transfer.inId) {
      await tx.transaction.update({
        where: { id: transfer.inId },
        data: { amount: inAmount, ...shared },
      });
    }
    for (const accountId of accountIds) {
      await recomputeAccountBalance(tx, accountId, householdId);
    }

    const row = await tx.transfer.findUnique({
      where: { id },
      include: transferInclude,
    });
    const json = row && toTransferJson(row);
    if (!json) throw new TransferNotFoundError();
    return json;
  });
}

export async function deleteTransfer(
  db: Db,
  args: { householdId: string; id: string }
): Promise<void> {
  const { householdId, id } = args;
  await db.$transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id, householdId);
    const present: string[] = [];
    for (const accountId of sortedUnique([...transfer.accountOf.values()])) {
      if (await lockAccountForBalanceWrite(tx, accountId, householdId)) {
        present.push(accountId);
      }
    }
    // The Transfer row first, so deleting the sides fires no SetNull on it.
    await tx.transfer.delete({ where: { id } });
    for (const sideId of [transfer.outId, transfer.inId]) {
      if (sideId) await tx.transaction.delete({ where: { id: sideId } });
    }
    for (const accountId of present) {
      await recomputeAccountBalance(tx, accountId, householdId);
    }
  });
}
