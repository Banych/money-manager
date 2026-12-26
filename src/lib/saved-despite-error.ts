import { isUniqueViolation } from '@/lib/shopping/errors';

/**
 * What a create that failed has stored after all, found by its `clientId`;
 * throws the create's own error when nothing is. Two ways there:
 *
 * - a concurrent send of the same id won the insert (P2002);
 * - the commit went through but its answer did not: Prisma fails a
 *   transaction whose commit outlasts the 5 s limit (P2028) or whose
 *   connection drops (P1017), though Postgres has saved it (reproduced on
 *   nonprod, 2026-12-26).
 *
 * `find` must read on `db`, outside the failed transaction.
 */
export async function savedDespiteError<T>(
  error: unknown,
  find: () => Promise<T | null>
): Promise<T> {
  let stored: T | null = null;
  try {
    stored = await find();
  } catch {
    // The create's own error says more than the re-read's.
  }
  if (stored === null) throw error;
  if (!isUniqueViolation(error)) {
    // eslint-disable-next-line no-console
    console.error('Saved despite an error:', error);
  }
  return stored;
}
