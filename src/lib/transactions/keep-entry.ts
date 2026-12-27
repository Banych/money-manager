import {
  enqueueEntry,
  type EntryInput,
  type EntryPreview,
  type EntryQueue,
} from '@/lib/transactions/entry-queue';

interface UpdatableStore {
  update: (
    userId: string,
    change: (queue: EntryQueue) => EntryQueue
  ) => boolean;
  generation: () => string;
}

export type KeepResult = 'kept' | 'signed-out' | 'refused';

/**
 * Puts an entry that got no answer in the user's queue, under the id it
 * was sent with. `sentIn` is the store's `generation()` when it was
 * submitted: a sign-out since then cleared the queue, and the entry must not
 * come back into it ('signed-out'). 'refused' is no user id to key it by, or
 * storage that takes no write. The caller says either, never silently.
 */
export function keepEntry(
  store: UpdatableStore,
  userId: string | undefined,
  input: EntryInput,
  preview: EntryPreview,
  at: string,
  sentIn: string
): KeepResult {
  if (store.generation() !== sentIn) return 'signed-out';
  if (!userId) return 'refused';
  const saved = store.update(userId, (queue) =>
    enqueueEntry(queue, { input, at, preview })
  );
  return saved ? 'kept' : 'refused';
}

/**
 * Waits for an entry's `send`, and runs `keep` if the page is left before
 * it ends (a menu tap that loads the page in full, the tab closed): the send
 * is cut with the page, and whether its failure still reaches this code is
 * the browser's choice. Kept while it may be saved too: the resend carries
 * the same id.
 */
export async function keepOnLeave<T>(
  send: Promise<T>,
  keep: () => void
): Promise<T> {
  window.addEventListener('pagehide', keep);
  try {
    return await send;
  } finally {
    window.removeEventListener('pagehide', keep);
  }
}

export const isEntryQueued = (queue: EntryQueue, clientId: string): boolean =>
  queue.entries.some((entry) => entry.input.clientId === clientId);
