import { Prisma } from '@/generated/prisma';
import { NextResponse } from 'next/server';

/**
 * A shopping route's 500: logs outside production and answers a generic
 * body, never the error's own message.
 */
export function internalError(error: unknown, what: string) {
  if (process.env.NODE_ENV !== 'production') {
    // eslint-disable-next-line no-console
    console.error(`Error ${what}:`, error);
  }
  return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
}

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
