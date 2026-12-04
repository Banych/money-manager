import { Prisma } from '@/generated/prisma';

/** Something a shopping request names is not in the household: a 404. */
export class ShoppingNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShoppingNotFoundError';
  }
}

/**
 * Whether a write failed on a unique index (Prisma P2002), including the
 * case-insensitive name indexes that live only in the migration's SQL
 * (seen on nonprod, 2026-12-04). Retry only outside an interactive
 * transaction: after this error Postgres refuses every later statement in
 * the same transaction.
 */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
