import {
  addListItem,
  deleteListItem,
  finishTripRequest,
  setItemChecked,
  ShoppingRequestError,
} from '@/lib/shopping/client';
import {
  countServerError,
  enqueue,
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
    // Signed out meanwhile: keep the change for after signing in again.
    if (error.status === 401) return 'network';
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
      if (itemId === null) {
        // Wait only while its add is still ahead in the queue; with no add
        // left (refused, cancelled) and no id, the tick has nothing to do.
        const clientId = change.itemId.slice('local:'.length);
        const addWaits = state.changes.some(
          (c) => c.type === 'add' && c.input.clientId === clientId
        );
        return addWaits ? 'network' : { kind: 'sent' };
      }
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
    if (change.type === 'delete') {
      // A 404 counts as done in deleteListItem: it is gone either way.
      await deleteListItem(change.itemId);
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
  /**
   * True once the queue was cleared under the run (sign-out): from then on
   * the run saves nothing and stops, so a send that was in flight cannot
   * write the cleared queue back.
   */
  stopped?: () => boolean;
}

let running: Promise<{ sent: number; refused: string[] }> | null = null;

type Lock = <T>(run: () => Promise<T>) => Promise<T>;

/**
 * Whether a run is going in this tab. A caller that finds one shares it
 * (`flushQueue`) and should leave reporting its result to the starter.
 */
export const isFlushing = () => running !== null;

/**
 * One run across the browser's tabs (Web Locks), or in this tab only where
 * they are missing: two tabs sending the same queue could send a tick and
 * its untick out of order.
 */
const browserLock: Lock = <T>(run: () => Promise<T>) =>
  typeof navigator !== 'undefined' && navigator.locks
    ? // The lock resolves with what `run` resolves to; TypeScript 5.9's DOM
      // types read it as a promise of `run`'s promise.
      (navigator.locks.request(
        'money-manager:shopping-queue',
        run
      ) as Promise<T>)
    : run();

/**
 * Sends the queue in order until it is empty or a change gets no answer (or
 * a server error, counted; the fifth gives the change up). The queue is
 * read again before each change and right before each save (another tab, or
 * a change made meanwhile), and saved after each answer. One run at a time:
 * a call while a run is going shares that run. Once `store.stopped()` says
 * so, nothing more is saved or sent.
 */
export function flushQueue(
  store: QueueStore,
  lock: Lock = browserLock,
  /** Called after each change is answered (to refresh the list at once). */
  onSettled?: (change: QueuedChange, outcome: SendOutcome) => void
): Promise<{ sent: number; refused: string[] }> {
  if (running) return running;
  const run = lock(async () => {
    let sent = 0;
    const refused: string[] = [];
    const stopped = () => store.stopped?.() ?? false;
    for (;;) {
      if (stopped()) break;
      const state = store.load();
      const change = state.changes[0];
      if (!change) break;
      let outcome = await sendChange(change, state);
      if (stopped() || outcome === 'network') break;
      if (outcome.kind === 'server') {
        if ((change.serverErrors ?? 0) + 1 < MAX_SERVER_ERRORS) {
          store.save(countServerError(store.load(), change.id));
          break;
        }
        outcome = { kind: 'refused', message: outcome.message };
      }
      if (
        change.type === 'add' &&
        outcome.kind === 'sent' &&
        outcome.itemId &&
        !store.load().changes.some((c) => c.id === change.id)
      ) {
        // Deleted on this phone while its add was on its way. With no
        // answer, the delete waits in the queue like any change.
        const itemId = outcome.itemId;
        await deleteListItem(itemId).catch(
          () =>
            !stopped() &&
            store.save(
              enqueue(store.load(), {
                id: `delete-${itemId}`,
                at: new Date().toISOString(),
                type: 'delete',
                itemId,
              })
            )
        );
        if (stopped()) break;
      }
      // Read again right before saving: changes queued during the awaits
      // above must not be overwritten.
      store.save(settleChange(store.load(), change.id, outcome));
      onSettled?.(change, outcome);
      if (outcome.kind === 'sent') sent += 1;
      else refused.push(outcome.message);
    }
    return { sent, refused };
  });
  // Set after `lock()` returns: without Web Locks the run can already be
  // over (an empty queue awaits nothing), and clearing inside it would come
  // first and leave a finished run here for ever.
  running = run;
  const clear = () => {
    if (running === run) running = null;
  };
  run.then(clear, clear);
  return run;
}
