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
}

/**
 * Puts an entry that got no answer in the user's queue, under the id it
 * was sent with. False when it could not be kept (no user id to key it
 * by, or storage refused): the caller then says so, never silently.
 */
export function keepEntry(
  store: UpdatableStore,
  userId: string | undefined,
  input: EntryInput,
  preview: EntryPreview,
  at: string
): boolean {
  if (!userId) return false;
  return store.update(userId, (queue) =>
    enqueueEntry(queue, { input, at, preview })
  );
}

export const isEntryQueued = (queue: EntryQueue, clientId: string): boolean =>
  queue.entries.some((entry) => entry.input.clientId === clientId);
