import { EntryRequestError, postEntry } from '@/lib/transactions/entry-client';
import {
  countEntryServerError,
  settleEntry,
  type EntryOutcome,
  type EntryQueue,
  type QueuedEntry,
} from '@/lib/transactions/entry-queue';

/** How many server errors (5xx) an entry gets before it is given up. */
export const MAX_ENTRY_SERVER_ERRORS = 5;

export type EntrySend =
  | 'sent'
  | 'network'
  | { server: string }
  | { refused: string };

/**
 * Posts one waiting entry with its `clientId`. No answer, and a 401
 * (signed out meanwhile: kept for after signing in again), wait; a 5xx is
 * a server error; any other refusal gives the entry up.
 */
export async function sendEntry(entry: QueuedEntry): Promise<EntrySend> {
  try {
    await postEntry(entry.input);
    return 'sent';
  } catch (error) {
    if (error instanceof EntryRequestError) {
      if (error.status === 401) return 'network';
      return error.status >= 500
        ? { server: error.message }
        : { refused: error.message };
    }
    // No answer, or anything unexpected: the entry waits for the next run
    // rather than the run failing with what it already sent uncounted.
    return 'network';
  }
}

type Lock = <T>(run: () => Promise<T>) => Promise<T>;

/** One run across the browser's tabs (Web Locks), else in this tab only. */
const browserLock: Lock = <T>(run: () => Promise<T>) =>
  typeof navigator !== 'undefined' && navigator.locks
    ? (navigator.locks.request('money-manager:entry-queue', run) as Promise<T>)
    : run();

interface EntryStore {
  load: () => EntryQueue;
  save: (queue: EntryQueue) => void;
}

interface FlushOptions {
  /**
   * Whether the browser's session is the queue's user. The server keys a
   * resend by its author, so an entry sent on another user's cookie would
   * be saved twice.
   */
  isOwner: () => Promise<boolean>;
  lock?: Lock;
  send?: (entry: QueuedEntry) => Promise<EntrySend>;
  /** Whose queue: a run joins only a run for the same key. */
  key?: string;
}

type FlushResult = { sent: number; refused: string[] };

const running = new Map<string, Promise<FlushResult>>();

/** Whether a run for `key` is going in this tab (a caller joining it shares it). */
export const isEntryFlushing = (key = '') => running.has(key);

/**
 * Sends the entries that wait when the run starts, once each, in order. No
 * answer stops the run; a server error is counted and the run goes on (the
 * entries are independent); the fifth gives the entry up as maybe saved.
 * Every settle reads the queue again right before saving, with nothing
 * awaited between, so an entry cleared meanwhile is not written back.
 */
export function flushEntries(
  store: EntryStore,
  { isOwner, lock = browserLock, send = sendEntry, key = '' }: FlushOptions
): Promise<FlushResult> {
  const going = running.get(key);
  if (going) return going;
  const run = lock(async () => {
    let sent = 0;
    const refused: string[] = [];
    const ids = store.load().entries.map((e) => e.input.clientId);
    if (ids.length === 0 || !(await isOwner())) return { sent, refused };
    for (const id of ids) {
      const entry = store.load().entries.find((e) => e.input.clientId === id);
      if (!entry) continue;
      const answer = await send(entry);
      if (answer === 'network') break;
      let outcome: EntryOutcome;
      if (answer === 'sent') {
        outcome = { kind: 'sent' };
      } else if ('server' in answer) {
        if ((entry.serverErrors ?? 0) + 1 < MAX_ENTRY_SERVER_ERRORS) {
          store.save(countEntryServerError(store.load(), id));
          continue;
        }
        outcome = { kind: 'refused', message: answer.server, maybeSaved: true };
      } else {
        outcome = {
          kind: 'refused',
          message: answer.refused,
          maybeSaved: false,
        };
      }
      store.save(settleEntry(store.load(), id, outcome));
      if (outcome.kind === 'sent') sent += 1;
      else refused.push(outcome.message);
    }
    return { sent, refused };
  });
  // Set after `lock()` returns: without Web Locks an empty run can already
  // be over, and clearing inside it would come first.
  running.set(key, run);
  const clear = () => {
    if (running.get(key) === run) running.delete(key);
  };
  run.then(clear, clear);
  return run;
}
