import type { OnlyQueued } from '@/lib/change-count';
import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import type {
  CreateListItemInput,
  FinishTripInput,
} from '@/lib/validators/shopping.validator';
import type { CreateTransactionData } from '@/lib/validators/transaction.validator';

/**
 * Shopping changes made without signal, waiting on the phone to be sent in
 * order (shopping spec, "Working without signal"). Pure functions over a
 * plain state; the hooks keep it in `localStorage` and the sender
 * (`offline-sync.ts`) works through it.
 */

/**
 * How a waiting add shows on the list: its kind's name and category (so it
 * sits in its section) and the product picked or typed. Adds saved before
 * the category and product were kept have only the name.
 */
export interface AddPreview {
  kindName: string;
  category?: NonNullable<ShoppingListItemJson['kind']['category']> | null;
  product?: { brand: string | null; name: string | null } | null;
}

/** One change waiting to be sent. */
export type QueuedChange = {
  id: string;
  at: string;
  /** Server errors (5xx) so far; after a few the change is given up. */
  serverErrors?: number;
} & (
  | {
      type: 'add';
      input: CreateListItemInput & { clientId: string };
      preview: AddPreview;
    }
  | { type: 'tick'; itemId: string; checked: boolean }
  /** A server item to delete (an add cancelled while it was being sent). */
  | { type: 'delete'; itemId: string }
  | {
      type: 'finish';
      input: FinishTripInput & { clientId: string };
      shopName: string;
    }
);

/** A finish the server refused, kept so the user can read why and discard it. */
export interface FailedChange {
  id: string;
  message: string;
  at: string;
  shopName: string;
  /** What was paid, so it can still be logged as an expense. */
  payment?: { accountId: string; amount: number; date: string };
}

export interface QueueState {
  changes: QueuedChange[];
  /** An offline add's clientId → the item id the server gave it. */
  resolved: Record<string, string>;
  failed: FailedChange[];
}

export const EMPTY_QUEUE: QueueState = {
  changes: [],
  resolved: {},
  failed: [],
};

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

export const queueKey = (userId: string) =>
  `money-manager:shopping-queue:${userId}`;

/**
 * Drops every user's queue: called on sign-out, so a shared browser keeps no
 * item names or payment amounts for the next person. Changes still waiting
 * are lost with it.
 */
export function clearQueues(
  storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | null
): void {
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(queueKey(''))) keys.push(key);
    }
    keys.forEach((key) => storage.removeItem(key));
  } catch {
    // Storage that refuses access holds nothing to clear.
  }
}

/**
 * Changes still waiting or failed, over every user's queue in `storage`,
 * leaving out the users `skip` names (their queue is counted elsewhere).
 */
export function waitingChanges(
  storage: (ReadableStorage & Pick<Storage, 'length' | 'key'>) | null,
  skip: (userId: string) => boolean = () => false
): number {
  if (!storage) return 0;
  const prefix = queueKey('');
  let count = 0;
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const userId = key.slice(prefix.length);
      if (skip(userId)) continue;
      const state = loadQueue(storage, userId);
      count += state.changes.length + state.failed.length;
    }
  } catch {
    return count;
  }
  return count;
}

/**
 * The mutations that can answer "queued" (`meta.onlyQueued`): an add that
 * answered `null`, an "Undo" of a delete with no `item`, a finish that
 * answered `id: null`, a line tick that saved no row (each queued or
 * refused). A line tick that sent some rows saved those.
 */
export const onlyQueued = {
  add: (data) => data === null,
  readd: (data) =>
    typeof data === 'object' && data !== null && 'item' in data
      ? data.item === null
      : false,
  finish: (data) =>
    typeof data === 'object' && data !== null && 'id' in data
      ? data.id === null
      : false,
  lineTick: (data, variables) => {
    const answer = data as
      { queued?: unknown[]; refused?: unknown[] } | undefined;
    const ids = (variables as { ids?: unknown[] } | undefined)?.ids;
    return (
      Array.isArray(answer?.queued) &&
      Array.isArray(answer.refused) &&
      Array.isArray(ids) &&
      ids.length > 0 &&
      answer.queued.length + answer.refused.length === ids.length
    );
  },
} satisfies Record<string, OnlyQueued>;

const LOCAL_PREFIX = 'local:';

/** The id an item added offline has on this phone until its add is sent. */
export const localItemId = (clientId: string) => LOCAL_PREFIX + clientId;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isNullableString = (value: unknown) =>
  value === null || typeof value === 'string';

const isOptionalCategory = (value: unknown) =>
  value === undefined ||
  value === null ||
  (isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.sortOrder === 'number');

const isOptionalProduct = (value: unknown) =>
  value === undefined ||
  value === null ||
  (isObject(value) &&
    isNullableString(value.brand) &&
    isNullableString(value.name));

/** A finish's payment as the server takes it: logged, or an expense id. */
const isFinishPayment = (value: unknown): boolean => {
  if (!isObject(value)) return false;
  if (value.mode === 'attach') return typeof value.transactionId === 'string';
  return (
    value.mode === 'log' &&
    typeof value.accountId === 'string' &&
    typeof value.amount === 'number' &&
    typeof value.date === 'string'
  );
};

/**
 * Whether stored data is a change this code can send and settle. Anything
 * else (old, corrupt or hand-edited) is dropped on load: one unreadable
 * change at the head of the queue would otherwise block it for good.
 */
const isChange = (value: unknown): value is QueuedChange => {
  if (!isObject(value)) return false;
  if (typeof value.id !== 'string' || typeof value.at !== 'string')
    return false;
  if (
    value.serverErrors !== undefined &&
    typeof value.serverErrors !== 'number'
  ) {
    return false;
  }
  switch (value.type) {
    case 'add':
      return (
        isObject(value.input) &&
        typeof value.input.clientId === 'string' &&
        (typeof value.input.kindId === 'string' ||
          typeof value.input.kindName === 'string') &&
        isObject(value.preview) &&
        typeof value.preview.kindName === 'string' &&
        isOptionalCategory(value.preview.category) &&
        isOptionalProduct(value.preview.product)
      );
    case 'tick':
      return (
        typeof value.itemId === 'string' && typeof value.checked === 'boolean'
      );
    case 'delete':
      return typeof value.itemId === 'string';
    case 'finish':
      return (
        isObject(value.input) &&
        typeof value.input.clientId === 'string' &&
        isFinishPayment(value.input.payment) &&
        typeof value.shopName === 'string'
      );
    default:
      return false;
  }
};

const isPayment = (value: unknown): value is FailedChange['payment'] =>
  isObject(value) &&
  typeof value.accountId === 'string' &&
  typeof value.amount === 'number' &&
  typeof value.date === 'string';

/** A failed draft; a payment that does not read is dropped, the draft kept. */
const readFailed = (value: unknown): FailedChange | null => {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    typeof value.message !== 'string' ||
    typeof value.at !== 'string' ||
    typeof value.shopName !== 'string'
  ) {
    return null;
  }
  const draft: FailedChange = {
    id: value.id,
    message: value.message,
    at: value.at,
    shopName: value.shopName,
  };
  if (isPayment(value.payment)) draft.payment = value.payment;
  return draft;
};

/**
 * The user's queue from storage. Anything unreadable (no storage, a throwing
 * one, corrupt JSON, an unknown shape) reads as an empty queue, and unknown
 * changes are dropped, so old or broken data never breaks the page.
 */
export function loadQueue(
  storage: ReadableStorage | null,
  userId: string
): QueueState {
  try {
    const raw = storage?.getItem(queueKey(userId));
    if (!raw) return EMPTY_QUEUE;
    const parsed: unknown = JSON.parse(raw);
    if (!isObject(parsed) || !Array.isArray(parsed.changes)) return EMPTY_QUEUE;
    const resolved: Record<string, string> = {};
    if (isObject(parsed.resolved)) {
      for (const [clientId, itemId] of Object.entries(parsed.resolved)) {
        if (typeof itemId === 'string') resolved[clientId] = itemId;
      }
    }
    return {
      changes: parsed.changes.filter(isChange),
      resolved,
      failed: Array.isArray(parsed.failed)
        ? parsed.failed
            .map(readFailed)
            .filter((f): f is FailedChange => f !== null)
        : [],
    };
  } catch {
    return EMPTY_QUEUE;
  }
}

/**
 * Saves the queue; answers whether it was saved (false without storage, or
 * when it refuses: private mode, full). The caller keeps it in memory then.
 */
export function saveQueue(
  storage: WritableStorage | null,
  userId: string,
  state: QueueState
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(queueKey(userId), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function enqueue(state: QueueState, change: QueuedChange): QueueState {
  return { ...state, changes: [...state.changes, change] };
}

/**
 * The server id for an item id a change names: a local id becomes the id its
 * add got, or null while that add has not been sent; a server id stays.
 */
export function resolveItemId(
  state: QueueState,
  itemId: string
): string | null {
  if (!itemId.startsWith(LOCAL_PREFIX)) return itemId;
  return state.resolved[itemId.slice(LOCAL_PREFIX.length)] ?? null;
}

/** What sending a change came to. */
export type SendOutcome =
  { kind: 'sent'; itemId?: string } | { kind: 'refused'; message: string };

/**
 * The queue after one change's answer: sent or refused, the change leaves
 * the queue; a sent add records its server id; a refused finish is kept as
 * a failed draft (the spec: "the phone keeps the draft and says so").
 */
export function settleChange(
  state: QueueState,
  id: string,
  outcome: SendOutcome
): QueueState {
  const change = state.changes.find((c) => c.id === id);
  if (!change) return state;
  let changes = state.changes.filter((c) => c.id !== id);
  let resolved = state.resolved;
  let failed = state.failed;
  if (outcome.kind === 'sent') {
    if (change.type === 'add' && outcome.itemId) {
      resolved = { ...resolved, [change.input.clientId]: outcome.itemId };
    }
  } else if (change.type === 'add') {
    // The item will never exist: what was queued for it goes too, or a
    // tick waiting for its id would block the queue for ever.
    const local = localItemId(change.input.clientId);
    changes = changes.filter((c) => !(c.type === 'tick' && c.itemId === local));
  } else if (change.type === 'finish') {
    failed = [
      ...failed,
      {
        id: change.id,
        message: outcome.message,
        at: change.at,
        shopName: change.shopName,
        ...(change.input.payment.mode === 'log'
          ? {
              payment: {
                accountId: change.input.payment.accountId,
                amount: change.input.payment.amount,
                date: change.input.payment.date,
              },
            }
          : {}),
      },
    ];
  }
  return { changes, resolved: pruneResolved(resolved), failed };
}

/** How many sent adds' server ids are remembered. */
const RESOLVED_LIMIT = 100;

/**
 * The newest ids only. They are not dropped as soon as no queued change
 * names them: a tick can be queued a moment after its add was sent (the
 * tap landed while the send was settling), and it must still find the id.
 */
function pruneResolved(
  resolved: Record<string, string>
): Record<string, string> {
  const entries = Object.entries(resolved);
  return entries.length <= RESOLVED_LIMIT
    ? resolved
    : Object.fromEntries(entries.slice(-RESOLVED_LIMIT));
}

/** The change after one more server error (5xx). */
export function countServerError(state: QueueState, id: string): QueueState {
  return {
    ...state,
    changes: state.changes.map((change) =>
      change.id === id
        ? { ...change, serverErrors: (change.serverErrors ?? 0) + 1 }
        : change
    ),
  };
}

/**
 * Cancels an item that exists only on this phone: its queued add and every
 * tick queued for it (deleting it must not send it later).
 */
export function dropLocalItem(state: QueueState, clientId: string): QueueState {
  const local = localItemId(clientId);
  return {
    ...state,
    changes: state.changes.filter(
      (change) =>
        !(change.type === 'add' && change.input.clientId === clientId) &&
        !(change.type === 'tick' && change.itemId === local)
    ),
  };
}

/**
 * The expense "Log as expense" sends for a failed trip, or null when it kept
 * no payment. The trip's own id is the `clientId`: it is stored with the
 * trip and the payment never changes, so a second tap after a save the phone
 * did not hear of is answered with the stored entry, also after a reload.
 * `finishTrip()` logs its expense under the same id, so a trip that was
 * saved after all gets no second expense.
 */
export function failedTripExpense(
  failed: FailedChange
): (CreateTransactionData & { clientId: string }) | null {
  if (!failed.payment) return null;
  return {
    amount: failed.payment.amount,
    type: 'EXPENSE',
    date: failed.payment.date,
    accountId: failed.payment.accountId,
    category: 'Food & Groceries',
    description: failed.shopName,
    clientId: failed.id,
  };
}

export function discardFailed(state: QueueState, id: string): QueueState {
  return { ...state, failed: state.failed.filter((f) => f.id !== id) };
}

/**
 * The list as this phone should show it: pending adds appear (with their
 * local id, at the end) unless the server already has them, pending ticks
 * and unticks are applied, and a pending finish takes the user's ticked
 * items off the list as the server will, all in queue order.
 */
export function applyQueueToList(
  list: ShoppingListItemJson[],
  state: QueueState,
  user: { id: string; name: string | null }
): ShoppingListItemJson[] {
  if (state.changes.length === 0) return list;
  let result = list;
  for (const change of state.changes) {
    if (change.type === 'add') {
      const { clientId } = change.input;
      if (result.some((item) => item.clientId === clientId)) continue;
      result = [
        ...result,
        {
          id: localItemId(clientId),
          clientId,
          kind: {
            id: localItemId(clientId),
            name: change.preview.kindName,
            category: change.preview.category ?? null,
          },
          product: change.preview.product
            ? { id: localItemId(clientId), ...change.preview.product }
            : null,
          quantity: change.input.quantity ?? null,
          unit: change.input.unit ?? null,
          note: change.input.note ?? null,
          recipe: null,
          addedBy: null,
          addedById: user.id,
          checkedAt: null,
          checkedBy: null,
          checkedById: null,
          createdAt: change.at,
        },
      ];
    } else if (change.type === 'delete') {
      result = result.filter((item) => item.id !== change.itemId);
    } else if (change.type === 'finish') {
      result = result.filter(
        (item) => !(item.checkedAt !== null && item.checkedById === user.id)
      );
    } else if (change.type === 'tick') {
      const id = resolveItemId(state, change.itemId) ?? change.itemId;
      result = result.map((item) =>
        item.id === id || item.id === change.itemId
          ? {
              ...item,
              checkedAt: change.checked ? change.at : null,
              checkedById: change.checked ? user.id : null,
              checkedBy: change.checked ? user.name : null,
            }
          : item
      );
    }
  }
  return result;
}
