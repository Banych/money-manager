import type { Prisma } from '@/generated/prisma';

/**
 * The only spelling of "is (not) a side of a transfer" (transfers spec,
 * Data). A side stays a side after its partner is gone: its own key on the
 * `Transfer` row is still set. No `db` import: the success test loads this
 * module through jiti with its own client.
 */

/** Not a side of any transfer: a plain entry. */
export const notTransferSide = {
  transferOut: { is: null },
  transferIn: { is: null },
} satisfies Prisma.TransactionWhereInput;

/** A side of a transfer, either one. */
export const isTransferSide = {
  NOT: notTransferSide,
} satisfies Prisma.TransactionWhereInput;

/**
 * Not the in side of a transfer: plain entries and out sides, so a transfer
 * counts once (the trial's habit count).
 */
export const notTransferInSide = {
  transferIn: { is: null },
} satisfies Prisma.TransactionWhereInput;
