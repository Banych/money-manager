import {
  addListItem,
  finishTripRequest,
  setItemChecked,
  ShoppingRequestError,
} from '@/lib/shopping/client';
import {
  countServerError,
  resolveItemId,
  settleChange,
  type QueuedChange,
  type QueueState,
  type SendOutcome,
} from '@/lib/shopping/offline-queue';

/**
 * Whether a change that failed should wait in the queue instead of showing
 * an error: when the browser says it is offline, or the request got no
 * answer at all. A refusal or a server error while online is a real error.
 */
export function shouldQueue(error: unknown, online: boolean): boolean {
  return !online || classifySendError(error) === 'network';
}

/** How many server errors (5xx) a change gets before it is given up. */
export const MAX_SERVER_ERRORS = 5;

/**
 * How a failed send counts: no answer (a failed fetch) is "network", kept
 * and tried again later without limit; a server error (5xx) is "server",
 * tried again a few times; a refusal (4xx) drops the change.
 */
export function classifySendError(
  error: unknown
): 'network' | 'server' | { refused: string } {
  if (error instanceof ShoppingRequestError) {
    return error.status < 500 ? { refused: error.message } : 'server';
  }
  return 'network';
}

/**
 * Sends one queued change with the usual fetch wrappers. A tick of an item
 * whose add has not been sent yet waits ("network"): the queue keeps order,
 * so its add is sent first.
 */
export async function sendChange(
  change: QueuedChange,
  state: QueueState
): Promise<SendOutcome | 'network' | { kind: 'server'; message: string }> {
  try {
    if (change.type === 'add') {
      const item = await addListItem(change.input);
      return { kind: 'sent', itemId: item.id };
    }
    if (change.type === 'tick') {
      const itemId = resolveItemId(state, change.itemId);
      if (itemId === null) return 'network';
      try {
        await setItemChecked(itemId, change.checked);
      } catch (error) {
        // Gone (404) or taken by a trip (409): the tick has nothing left to
        // do, and the item was most likely bought; no message.
        if (
          error instanceof ShoppingRequestError &&
          (error.status === 404 || error.status === 409)
        ) {
          return { kind: 'sent' };
        }
        throw error;
      }
      return { kind: 'sent' };
    }
    await finishTripRequest(change.input);
    return { kind: 'sent' };
  } catch (error) {
    const outcome = classifySendError(error);
    if (outcome === 'network') return 'network';
    if (outcome === 'server') {
      return { kind: 'server', message: (error as Error).message };
    }
    return { kind: 'refused', message: outcome.refused };
  }
}

interface QueueStore {
  load: () => QueueState;
  save: (state: QueueState) => void;
}

let running: Promise<{ sent: number; refused: string[] }> | null = null;

/**
 * Sends the queue in order until it is empty or a change gets no answer (or
 * a server error, counted; the fifth gives the change up).
 * The queue is re-read before each change (another tab, or a change made
 * meanwhile) and saved after each answer. One run at a time: a call while a
 * run is going shares that run.
 */
export function flushQueue(
  store: QueueStore
): Promise<{ sent: number; refused: string[] }> {
  if (running) return running;
  running = (async () => {
    let sent = 0;
    const refused: string[] = [];
    try {
      for (;;) {
        const state = store.load();
        const change = state.changes[0];
        if (!change) break;
        let outcome = await sendChange(change, state);
        if (outcome === 'network') break;
        if (outcome.kind === 'server') {
          if ((change.serverErrors ?? 0) + 1 < MAX_SERVER_ERRORS) {
            store.save(countServerError(store.load(), change.id));
            break;
          }
          outcome = { kind: 'refused', message: outcome.message };
        }
        store.save(settleChange(store.load(), change.id, outcome));
        if (outcome.kind === 'sent') sent += 1;
        else refused.push(outcome.message);
      }
    } finally {
      running = null;
    }
    return { sent, refused };
  })();
  return running;
}
