# Offline queue for money entries: plan

Spec: `docs/superpowers/specs/2026-12-10-money-entry-queue-design.md`.
Branch `feat/money-entry-queue`, stacked on `feat/transaction-client-id`
(PR 197). Implemented in the main session (concurrency and lifecycle),
tests first for every pure module. Vitest runs in `node` (no `window`)
and cannot render components or hooks, so every rule lives in a plain
function with its test. Revised after the plan check (8 defects, all
taken) and the spec review.

Acceptance commands (each its own run): `yarn test`, `yarn run lint`,
`yarn run format:check`, `yarn run type-check`, then `yarn run build`.

## Task 1: request helper — `src/lib/transactions/entry-client.ts`

```ts
export class EntryRequestError extends Error { constructor(message: string, readonly status: number) }
export class EntryNoAnswerError extends Error {}
/** POST /api/transactions with WRITE_TIMEOUT_MS (from shopping/client). */
export async function postEntry(input: CreateTransactionData): Promise<TransactionJson>
/** Whether the form should queue after this error: no answer, or 502/503/504. */
export function formQueues(error: unknown): boolean
```

`postEntry`: a thrown `fetch` (TypeError, AbortError, TimeoutError) becomes
`EntryNoAnswerError`; a non-OK answer reads its message detail first
(`details[0].message` for this route's zod issues array), else
`body.error`, else "Failed to create transaction".
Tests (`src/tests/lib/transactions/entry-client.test.ts`, `fetch` via
`vi.stubGlobal`): method, JSON body and an `AbortSignal` sent; 201 and 200
resolve with the JSON; a 409 with `{error}` throws EntryRequestError with
message and status; a 400 with `details[0].message` uses the detail; a
non-JSON 502 throws with the fallback; a TypeError and a TimeoutError
DOMException throw EntryNoAnswerError. `formQueues`: no-answer → true,
502/503/504 → true, 500/400/409 → false, a plain Error → false.

## Task 2: queue state — `src/lib/transactions/entry-queue.ts`

```ts
export interface EntryPreview {
  accountName: string;
  currency: string;
}
export type EntryInput = CreateTransactionData & { clientId: string };
export interface QueuedEntry {
  input: EntryInput;
  at: string;
  serverErrors?: number;
  preview: EntryPreview;
}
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
export const EMPTY_ENTRY_QUEUE: EntryQueue;
export const entryQueueKey: (userId: string) => string; // 'money-manager:entry-queue:<id>'
export function loadEntryQueue(storage, userId): EntryQueue; // unreadable → empty; bad entries dropped
export function saveEntryQueue(storage, userId, q): boolean; // empty → removeItem; refused → false
export function enqueueEntry(q, entry): EntryQueue; // same clientId already there → unchanged
export function settleEntry(
  q,
  clientId,
  outcome:
    | { kind: 'sent' }
    | { kind: 'refused'; message: string; maybeSaved: boolean }
): EntryQueue; // absent → unchanged
export function countEntryServerError(q, clientId): EntryQueue;
export function discardFailedEntry(q, clientId): EntryQueue;
export function retryFailedEntry(q, clientId, at: string): EntryQueue; // back to entries, errors reset
export function waitingEntries(storage): number; // entries + failed over every user's key
export function clearEntryQueues(storage): void; // every user's key
```

Tests (`src/tests/lib/transactions/entry-queue.test.ts`, a Map-backed
storage fake as in `offline-queue.test.ts`): round trip; corrupt JSON,
wrong shape and a throwing storage read empty; an entry missing clientId,
amount, accountId, type, date or preview is dropped, a good one beside it
kept; save of an empty queue removes the key; a refusing setItem answers
false; settle sent removes; settle refused moves to failed with message
and `maybeSaved`; settle of an id not there returns the same state;
countEntryServerError increments only its entry; retry moves back with the
same input and no errors; waiting and clear span two users' keys and leave
a `money-manager:shopping-queue:` key alone.

## Task 3: sending — `src/lib/transactions/entry-sync.ts`

```ts
type Lock = <T>(run: () => Promise<T>) => Promise<T>; // defined here, not imported
export const MAX_ENTRY_SERVER_ERRORS = 5;
export type EntrySend =
  | 'sent'
  | 'network'
  | { server: string }
  | { refused: string };
export async function sendEntry(entry: QueuedEntry): Promise<EntrySend>; // postEntry; 401 → 'network'
export function isEntryFlushing(): boolean;
export function flushEntries(
  store: { load(): EntryQueue; save(q: EntryQueue): void },
  options: {
    isOwner: () => Promise<boolean>;
    lock?: Lock;
    send?: (e: QueuedEntry) => Promise<EntrySend>;
  }
): Promise<{ sent: number; refused: string[] }>;
```

Inside the lock: an empty queue ends the run; `isOwner()` false ends it
with nothing sent. The ids waiting at the start are sent once each in
order, each looked up again with `load()` first (gone: skipped).
'network' stops the run; a server error saves
`countEntryServerError` and goes on, the fifth settles refused with
`maybeSaved: true`; a refusal settles with `maybeSaved: false`. Every
settle is `save(settleEntry(load(), …))` with nothing awaited between. A
call while a run is going shares it.
Tests (`src/tests/lib/transactions/entry-sync.test.ts`): `sendEntry`
with `vi.mock('@/lib/transactions/entry-client', async (importOriginal) =>
({ ...(await importOriginal()), postEntry: m.postEntry }))`: 201/200 →
sent, EntryNoAnswerError → network, 401 → network, 500 → server, 400 →
refused with message. `flushEntries` through its `send` option and a
fake store, lock `(run) => run()`: two sent in order; 'network' on the
first keeps both; a server error on the first still sends the second and
counts the first; the fifth server error moves it to failed with
`maybeSaved`; `isOwner` false sends nothing; an entry the store lost
during its send (a sign-out clear) is not written back; a second call
during a run gets the same promise.

## Task 4: store, hook and form

- `src/lib/transactions/entry-queue-store.ts`:
  `createEntryQueueStore(getStorage)` and the singleton
  `entryQueueStore` over `localStorage`. `subscribe`, `snapshot(userId)`
  (cached until a change), `read(userId)` (from storage, refreshing the
  cache and notifying when it differs), `update(userId, fn): boolean`
  (from storage, apply, save, notify; false when storage refused, the
  stored queue unchanged), `reload()`. Tests
  (`src/tests/lib/transactions/entry-queue-store.test.ts`): update saves
  and notifies; a refused save answers false; snapshot is the same object
  until a change; read after a direct storage clear returns empty.
- `useCreateTransaction(options?: { queues?: boolean })`
  (`src/hooks/useTransactions.ts`): `mutationFn: postEntry`; its
  `onError` toast is skipped only when `options.queues` and
  `formQueues(error)`. The shopping page's caller stays as it is.
- `src/lib/transaction-entry.ts`: `entryQueuedMessage(type)`,
  `ENTRY_NOT_KEPT_MESSAGE`, and `entryClientId(last, valuesKey, makeId)`
  → `{ id, valuesKey }` (reuses `last.id` when `last.valuesKey ===
valuesKey`, else `makeId()`). Tests in `transaction-entry.test.ts`.
- Form (`create-transaction-form.tsx`): `useSession()` for the user id;
  a ref holds the last `{ id, valuesKey }` (valuesKey = JSON of the
  cleaned data), cleared after a save or a queue. `onSubmit`: offline
  (`navigator.onLine === false`) → queue at once; else send with
  `clientId`, per-call `onError` queues when `formQueues(error)`.
  Queueing: no user id or `update` false → `toast.error(ENTRY_NOT_KEPT_MESSAGE)`,
  form kept; else the shared success steps (remember, reset, close) with
  `entryQueuedMessage`.

## Task 5: sender and banner

- `src/hooks/useEntryQueue.ts`: `flushEntryQueue(queryClient, userId)`
  (`flushEntries` with `load: () => entryQueueStore.read(userId)`, `save`
  through `update`, `isOwner` from next-auth's `getSession()`; the
  starter toasts nothing itself (the banner shows failures); after sent or
  refused invalidate `accountsKeys.all` and `transactionsKeys.all`;
  `countSavedChanges(sent)` by the starter), `useEntryQueue(userId)`
  (state via `useSyncExternalStore`, `discard`, `retry`),
  `useEntryQueueSender(userId)` (mount, `online`, visible, `storage` →
  reload, 30 s while waiting).
- `src/components/transactions/entry-queue-sync.tsx`, mounted in
  `src/app/layout.tsx` after `ShoppingQueueSync`: the waiting line, and
  per failed entry its text with Dismiss (and Try again when maybeSaved).
- Texts in `src/lib/transactions/entry-queue-view.ts`:
  `waitingEntriesText(n)`, `failedEntryText(failed)` (type word,
  `formatMoney` unsigned, account name, then "was not saved: <message>"
  or "may have been saved … Check Spending before adding it again."). Tests.

## Task 6: sign-out

- `waitingChangesMessage(n)` → "N change(s) made without signal
  has/have not been sent yet. Sign out and drop it/them?"; its test's
  expected strings updated to the new text.
- `profile-dropdown.tsx`: `waiting` sums `waitingChanges` and
  `waitingEntries`; `clear` runs `clearQueues` and `clearEntryQueues`.

## Task 7: docs

CLAUDE.md "Without signal" gets an entries bullet; the parking-lot row
says the client half is in this PR; a new row parks drawing waiting
entries into the lists.
