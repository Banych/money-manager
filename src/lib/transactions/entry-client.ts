import type { TransactionJson } from '@/lib/money';
import { WRITE_TIMEOUT_MS } from '@/lib/shopping/client';
import type { CreateTransactionData } from '@/lib/validators/transaction.validator';

/**
 * Posting a money entry (`POST /api/transactions`), shared by the "+" form
 * and the offline entry queue's sender (money entry queue spec).
 */

/** The server answered and refused, or failed (its status says which). */
export class EntryRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'EntryRequestError';
  }
}

/**
 * No answer came: the fetch failed (no signal) or the time limit cut it
 * off. The entry may still have been saved; a resend with the same
 * `clientId` is answered with the stored one.
 */
export class EntryNoAnswerError extends Error {
  constructor(message = 'No answer from the server') {
    super(message);
    this.name = 'EntryNoAnswerError';
  }
}

/**
 * How an entry's mutation is sent: once, whatever the connection. React
 * Query's own retry waits while the app is offline or hidden, so the form's
 * entry sat in memory only and was lost with the app; after a sign-out it
 * could also go out under the next session. The entry queue does the
 * resending, and a caller with no `clientId` must not send twice at all.
 */
export const ENTRY_SEND_OPTIONS = {
  retry: false,
  networkMode: 'always',
} as const;

const FALLBACK_MESSAGE = 'Failed to create transaction';

/** The server's reason: a validation detail first, then its error. */
async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json();
    // The route answers a validation error with zod's issues array.
    const detail = Array.isArray(body?.details)
      ? body.details[0]?.message
      : undefined;
    if (typeof detail === 'string') return detail;
    if (typeof body?.error === 'string') return body.error;
  } catch {
    // Not JSON (a proxy's error page): keep the plain message.
  }
  return FALLBACK_MESSAGE;
}

export async function postEntry(
  input: CreateTransactionData
): Promise<TransactionJson> {
  let response: Response;
  try {
    response = await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      // On a weak signal a request can hang without failing.
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
  } catch {
    throw new EntryNoAnswerError();
  }
  if (!response.ok) {
    throw new EntryRequestError(await errorMessage(response), response.status);
  }
  try {
    return await response.json();
  } catch {
    // The time limit also covers the body: cut off here, the entry was
    // most likely saved, and a resend is answered with it.
    throw new EntryNoAnswerError();
  }
}

/** Gateway errors, which Vercel can answer after the write was saved. */
export const GATEWAY_STATUSES = new Set([502, 503, 504]);

/**
 * Whether the form should keep the entry in the queue after this error,
 * rather than show it: no answer, or a gateway error. A refusal or a 500
 * stays in the form (its retry reuses the id while nothing changed).
 */
export function formQueues(error: unknown): boolean {
  if (error instanceof EntryNoAnswerError) return true;
  return (
    error instanceof EntryRequestError && GATEWAY_STATUSES.has(error.status)
  );
}
