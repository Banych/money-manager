import type { CreateTransactionData } from '@/lib/validators/transaction.validator';

/**
 * Money entries made without signal, waiting on the phone to be sent
 * (money entry queue spec). Pure functions over a plain state; the store
 * (`entry-queue-store.ts`) keeps it in `localStorage` and the sender
 * (`entry-sync.ts`) works through it. Each entry's `clientId` is its id
 * here and on the server, which answers a resend with the stored entry.
 */

/** What the banner names an entry by: its account as it was then. */
export interface EntryPreview {
  accountName: string;
  currency: string;
}

export type EntryInput = CreateTransactionData & { clientId: string };

export interface QueuedEntry {
  input: EntryInput;
  at: string;
  /** Server errors (5xx) so far; the fifth gives the entry up. */
  serverErrors?: number;
  preview: EntryPreview;
}

/** An entry given up: refused (not saved), or after server errors (maybe saved). */
export interface FailedEntry {
  input: EntryInput;
  at: string;
  preview: EntryPreview;
  message: string;
  maybeSaved: boolean;
}

export interface EntryQueue {
  entries: QueuedEntry[];
  failed: FailedEntry[];
}

export const EMPTY_ENTRY_QUEUE: EntryQueue = { entries: [], failed: [] };

export const entryQueueKey = (userId: string) =>
  `money-manager:entry-queue:${userId}`;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isOptionalString = (value: unknown) =>
  value === undefined || typeof value === 'string';

const isInput = (value: unknown): value is EntryInput =>
  isObject(value) &&
  typeof value.clientId === 'string' &&
  typeof value.amount === 'number' &&
  typeof value.accountId === 'string' &&
  (value.type === 'EXPENSE' || value.type === 'INCOME') &&
  typeof value.date === 'string' &&
  isOptionalString(value.description) &&
  isOptionalString(value.category);

const isPreview = (value: unknown): value is EntryPreview =>
  isObject(value) &&
  typeof value.accountName === 'string' &&
  typeof value.currency === 'string';

/**
 * Whether stored data is an entry this code can send. Anything else (old,
 * corrupt or hand-edited) is dropped on load.
 */
const isQueued = (value: unknown): value is QueuedEntry =>
  isObject(value) &&
  isInput(value.input) &&
  typeof value.at === 'string' &&
  (value.serverErrors === undefined ||
    typeof value.serverErrors === 'number') &&
  isPreview(value.preview);

const isFailed = (value: unknown): value is FailedEntry =>
  isObject(value) &&
  isInput(value.input) &&
  typeof value.at === 'string' &&
  isPreview(value.preview) &&
  typeof value.message === 'string' &&
  typeof value.maybeSaved === 'boolean';

/** The user's queue; anything unreadable reads as empty. */
export function loadEntryQueue(
  storage: Pick<Storage, 'getItem'> | null,
  userId: string
): EntryQueue {
  try {
    const raw = storage?.getItem(entryQueueKey(userId));
    if (!raw) return EMPTY_ENTRY_QUEUE;
    const parsed: unknown = JSON.parse(raw);
    if (!isObject(parsed) || !Array.isArray(parsed.entries)) {
      return EMPTY_ENTRY_QUEUE;
    }
    return {
      entries: parsed.entries.filter(isQueued),
      failed: Array.isArray(parsed.failed)
        ? parsed.failed.filter(isFailed)
        : [],
    };
  } catch {
    return EMPTY_ENTRY_QUEUE;
  }
}

/**
 * Saves the queue; an empty one removes the key, so a send that settles
 * after a sign-out cleared the queue writes nothing back. Answers whether
 * storage took it (false without storage, or when it refuses).
 */
export function saveEntryQueue(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null,
  userId: string,
  queue: EntryQueue
): boolean {
  if (!storage) return false;
  try {
    if (queue.entries.length === 0 && queue.failed.length === 0) {
      storage.removeItem(entryQueueKey(userId));
    } else {
      storage.setItem(entryQueueKey(userId), JSON.stringify(queue));
    }
    return true;
  } catch {
    return false;
  }
}

export function enqueueEntry(
  queue: EntryQueue,
  entry: QueuedEntry
): EntryQueue {
  const id = entry.input.clientId;
  if (queue.entries.some((e) => e.input.clientId === id)) return queue;
  return { ...queue, entries: [...queue.entries, entry] };
}

export type EntryOutcome =
  | { kind: 'sent' }
  | { kind: 'refused'; message: string; maybeSaved: boolean };

/**
 * The queue after an entry's answer: it leaves the queue, into `failed`
 * when refused. An entry no longer there (cleared meanwhile) changes
 * nothing.
 */
export function settleEntry(
  queue: EntryQueue,
  clientId: string,
  outcome: EntryOutcome
): EntryQueue {
  const entry = queue.entries.find((e) => e.input.clientId === clientId);
  if (!entry) return queue;
  const entries = queue.entries.filter((e) => e !== entry);
  if (outcome.kind === 'sent') return { ...queue, entries };
  return {
    entries,
    failed: [
      ...queue.failed,
      {
        input: entry.input,
        at: entry.at,
        preview: entry.preview,
        message: outcome.message,
        maybeSaved: outcome.maybeSaved,
      },
    ],
  };
}

export function countEntryServerError(
  queue: EntryQueue,
  clientId: string
): EntryQueue {
  return {
    ...queue,
    entries: queue.entries.map((e) =>
      e.input.clientId === clientId
        ? { ...e, serverErrors: (e.serverErrors ?? 0) + 1 }
        : e
    ),
  };
}

export function discardFailedEntry(
  queue: EntryQueue,
  clientId: string
): EntryQueue {
  return {
    ...queue,
    failed: queue.failed.filter((f) => f.input.clientId !== clientId),
  };
}

/** A failed entry back in the queue, with the same id and no errors. */
export function retryFailedEntry(
  queue: EntryQueue,
  clientId: string,
  at: string
): EntryQueue {
  const failed = queue.failed.find((f) => f.input.clientId === clientId);
  if (!failed) return queue;
  return enqueueEntry(discardFailedEntry(queue, clientId), {
    input: failed.input,
    at,
    preview: failed.preview,
  });
}

const PREFIX = entryQueueKey('');

function entryKeys(storage: Pick<Storage, 'length' | 'key'>): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  return keys;
}

/** Entries waiting or failed, over every user's queue in `storage`. */
export function waitingEntries(
  storage: Pick<Storage, 'length' | 'key' | 'getItem'> | null
): number {
  if (!storage) return 0;
  try {
    return entryKeys(storage).reduce((count, key) => {
      const queue = loadEntryQueue(storage, key.slice(PREFIX.length));
      return count + queue.entries.length + queue.failed.length;
    }, 0);
  } catch {
    return 0;
  }
}

/**
 * Drops every user's entries: called on sign-out, so a shared browser keeps
 * no amounts or descriptions for the next person.
 */
export function clearEntryQueues(
  storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | null
): void {
  if (!storage) return;
  try {
    entryKeys(storage).forEach((key) => storage.removeItem(key));
  } catch {
    // Storage that refuses access holds nothing to clear.
  }
}
