import { NextResponse } from 'next/server';
import { z, ZodError } from 'zod';
import {
  TransferChangedError,
  TransferInvalidError,
  TransferNotFoundError,
} from '@/lib/transfers/transfers';

/**
 * A transfer route's catch: a validation error is 400 with its details (the
 * entry routes' shape), a transfer error its own status, anything else a
 * logged 500 that never carries the error's text.
 */
export function transferErrorResponse(error: unknown, what: string) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: 'Invalid data', details: z.flattenError(error) },
      { status: 400 }
    );
  }
  if (error instanceof TransferNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof TransferInvalidError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof TransferChangedError) {
    return NextResponse.json({ error: 'TransferChanged' }, { status: 409 });
  }
  // eslint-disable-next-line no-console
  console.error(`Error ${what}:`, error);
  return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
}

export const invalidJson = () =>
  NextResponse.json({ error: 'Invalid JSON in request body' }, { status: 400 });

export const unauthorized = () =>
  NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
