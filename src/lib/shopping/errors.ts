import { Prisma } from '@/generated/prisma';
import { NextResponse } from 'next/server';
import { z, ZodError } from 'zod';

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

/** A shopping request that conflicts with the data's state: a 409. */
export class ShoppingConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShoppingConflictError';
  }
}

/** A shopping request that is well-formed but not allowed: a 400. */
export class ShoppingInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShoppingInvalidError';
  }
}

/**
 * The response for a shopping error thrown by a helper, or null when the
 * error is not one of them (the route then answers 500).
 */
export function shoppingErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof ShoppingNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof ShoppingConflictError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  if (error instanceof ShoppingInvalidError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return null;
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

/**
 * A shopping route's catch: a validation error is 400 with its details, a
 * shopping error its own status, anything else the generic 500.
 */
export function handleShoppingError(error: unknown, what: string) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: 'Invalid data provided', details: z.flattenError(error) },
      { status: 400 }
    );
  }
  return shoppingErrorResponse(error) ?? internalError(error, what);
}

/** A request's JSON body, or undefined when it is not JSON (answer 400). */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export const invalidJson = () =>
  NextResponse.json({ error: 'Invalid JSON in request body' }, { status: 400 });

export const unauthorized = () =>
  NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
