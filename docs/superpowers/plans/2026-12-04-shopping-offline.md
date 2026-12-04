# Shopping list without signal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With the list open, ticking, unticking, adding items and finishing
a trip keep working without signal: each change waits on the phone and is
sent in order when the signal is back (spec, "Working without signal").

**Architecture:** A pure queue model in `src/lib/shopping/offline-queue.ts`
(the queued changes, how they show on the list, and how a send's answer
updates the queue) kept in `localStorage` per user; a sender in
`src/lib/shopping/offline-sync.ts` that sends the queue in order with the
existing fetch wrappers; the list hooks put a change in the queue instead
of failing when the browser is offline or the request fails on the network,
and the page shows "N changes waiting to send". The server already accepts
resends (`clientId` on items and trips, idempotent ticks).

**Spec:** `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`
("Working without signal"). Builds on `feat/shopping-trips`.

## Global Constraints

- Covers a list opened before the signal dropped; opening the app with no
  signal at all is parked (parking lot, 2026-12-04).
- The queue survives closing the app (`localStorage`, key
  `money-manager:shopping-queue:<userId>`); it is sent on load, on the
  browser's `online` event, on returning to the app, and every 30 s while
  something waits.
- Order is kept: a change is sent only after every change before it is
  done; a network failure stops the run and keeps the rest.
- A refusal (4xx) drops that change and says why once; the next changes go
  on. A refused finish is kept as a failed draft the user can discard.
- Adds carry a `clientId`; a tick or untick of an item added offline
  waits for that add and then uses the item id the server gave it.
- Finishing offline is "log it now" only, dated when it was finished on
  the phone; the dialog hides "Already logged" while offline.
- No `localStorage` access during the server render; storage that throws
  (private mode, full) leaves the app working online.

## Review Focus

1. **A tick queued for an item added offline** must reach the server with
   the real id → `resolves a local id after its add` test.
2. **A network failure in the middle of a run** must keep that change and
   all after it, in order → `stops at a network failure` test.
3. **A tick refused with 409 (a trip took the item)** must be dropped, not
   retried forever → `drops a refused change` test.
4. **The same queue sent twice at once (two tabs, online + focus)** must
   not send a change twice → the sender's single-flight test.
5. **Corrupt or old storage** must not break the page → `loadQueue` test.

---

### Task 1: The queue model

**Files:** Create `src/lib/shopping/offline-queue.ts`; Test beside it.

**Produces:**
`QueuedChange = { id: string; at: string } & ({ type: 'add'; input: CreateListItemInput & { clientId: string }; preview: { kindName: string } } | { type: 'tick'; itemId: string; checked: boolean } | { type: 'finish'; input: FinishTripInput & { clientId: string }; shopName: string })`;
`QueueState = { changes: QueuedChange[]; resolved: Record<string, string>; failed: { id: string; message: string; at: string }[] }`;
`EMPTY_QUEUE`; `queueKey(userId)`; `loadQueue(storage, userId)` (corrupt or
foreign shape → empty); `saveQueue(storage, userId, state)` (a throwing
storage is ignored); `enqueue(state, change)`; `localItemId(clientId)`
(`'local:' + clientId`); `resolveItemId(state, itemId)` (a local id → the
server id once its add was sent, else null); `settleChange(state, id,
outcome)` with `outcome: { kind: 'sent'; itemId?: string } | { kind:
'refused'; message: string }` (sent: removed, an add records its id;
refused: removed, a finish goes to `failed`); `discardFailed(state, id)`;
`applyQueueToList(list, state, user: { id: string; name: string | null })`
(pending adds appear with their local id, last in their section's order,
pending ticks show as ticked by the user; nothing else changes).

### Task 2: Sending the queue

**Files:** Create `src/lib/shopping/offline-sync.ts`; Test beside it.

**Produces:** `classifySendError(error): 'network' | { refused: string }`
(`TypeError` or a `ShoppingRequestError` with status ≥ 500 → network; any
other `ShoppingRequestError` → refused with its message; a tick's 404 →
refused, silently); `flushQueue({ load, save, send }): Promise<{ sent:
number; refused: string[] }>` (in order; stops at a network failure;
single-flight: a second call while one runs returns the first's promise);
`sendChange(change, state)` using `addListItem`, `setItemChecked`,
`finishTripRequest` (a tick whose local id is unresolved waits: treated as
network).

### Task 3: The list hooks queue instead of failing

**Files:** Modify `src/hooks/useShoppingList.ts`,
`src/hooks/useShoppingTrips.ts`; Create `src/hooks/useOfflineQueue.ts`.

- `useOfflineQueue(userId)`: the queue as React state over `localStorage`
  (`useSyncExternalStore`, server snapshot empty), `enqueue`, `flush`,
  `discardFailed`; flushes on mount, `online`, visibility back, and every
  30 s while changes wait; after a flush that sent something, invalidates
  the shopping and money queries; shows refusals once (toast).
- Add, tick and finish: `networkMode: 'always'`; when `navigator.onLine` is
  false, or the request fails on the network, the change goes to the queue
  and the mutation resolves as queued (no error toast, the optimistic tick
  stays). Delete and the receipt step stay online-only.

### Task 4: Page

- The list shows `applyQueueToList(...)`; a badge "N changes waiting to
  send" (with "Send now"); failed finish drafts with their message and
  "Discard".
- Finish dialog: while offline only "Log it now", with a note; a queued
  finish closes with "Saved on this phone; it will be sent when the signal
  is back" and stays on the list.
- A queued add shows "waiting to send" instead of "added by".

### Task 5: Verify, real target, docs, review loop

As before; the real target is the queue logic against `nonprod` through the
same fetch wrappers in a node script (no browser): queue an add, a tick of
that add, a finish; flush; check the trip and its line; clean up.
