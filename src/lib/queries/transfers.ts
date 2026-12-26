import { Prisma } from '@/generated/prisma';
import { authorName, authorSelect } from '@/lib/author';
import { db } from '@/lib/db';
import { moneyToNumber } from '@/lib/money';

const sideSelect = {
  select: {
    id: true,
    amount: true,
    date: true,
    description: true,
    accountId: true,
    account: { select: { name: true, currency: true } },
  },
} as const;

/** What a transfer is read with, for {@link toTransferJson}. */
export const transferInclude = {
  user: authorSelect,
  outSide: sideSelect,
  inSide: sideSelect,
} as const;

type TransferRow = Prisma.TransferGetPayload<{
  include: typeof transferInclude;
}>;
type SideRow = NonNullable<TransferRow['outSide']>;

/** One side of a transfer, as the API sends it. */
export interface TransferSideJson {
  transactionId: string;
  accountId: string;
  accountName: string;
  currency: string;
  amount: number;
}

/**
 * A transfer as the API sends it. A side is null once its account is
 * deleted (a half transfer); the date and note are the sides' own, which a
 * transfer write keeps equal.
 */
export interface TransferJson {
  id: string;
  date: string;
  description: string | null;
  by: string;
  out: TransferSideJson | null;
  in: TransferSideJson | null;
}

function toSideJson(side: SideRow | null): TransferSideJson | null {
  if (!side) return null;
  return {
    transactionId: side.id,
    accountId: side.accountId,
    accountName: side.account.name,
    currency: side.account.currency,
    amount: moneyToNumber(side.amount),
  };
}

/** The transfer, or null when both sides are gone (nothing left to show). */
export function toTransferJson(row: TransferRow): TransferJson | null {
  const side = row.outSide ?? row.inSide;
  if (!side) return null;
  return {
    id: row.id,
    date: side.date.toISOString(),
    description: side.description,
    by: authorName(row.user) ?? 'Someone',
    out: toSideJson(row.outSide),
    in: toSideJson(row.inSide),
  };
}

/**
 * The transfer its author already sent with this `clientId` (kept on the
 * outgoing entry), or null. An ordinary entry's id finds nothing.
 */
export async function findTransferByClientId(args: {
  householdId: string;
  userId: string;
  clientId: string;
}): Promise<TransferJson | null> {
  const { householdId, userId, clientId } = args;
  const row = await db.transfer.findFirst({
    where: { householdId, outSide: { userId, clientId } },
    include: transferInclude,
  });
  return row ? toTransferJson(row) : null;
}

/** The household's transfer, or null (another household's, or gone). */
export async function getTransfer(
  id: string,
  householdId: string
): Promise<TransferJson | null> {
  const row = await db.transfer.findFirst({
    where: { id, householdId },
    include: transferInclude,
  });
  return row ? toTransferJson(row) : null;
}
