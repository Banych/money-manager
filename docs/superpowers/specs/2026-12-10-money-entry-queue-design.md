# Offline queue for money entries

Date: 2026-12-10. Status: **self-approved overnight** (night
20261210-002933-a99bada3), after an Opus review and the plan check. Vlad
reviews it in the morning. Revised after the Opus review (APPROVE WITH
CHANGES, 9 findings: 1–5, 7 and 9 taken into the decisions, 6 and 8
recorded under "Not covered") and the plan check (8 defects, all taken).

Parking-lot row (2026-11-11, family gap audit): "No offline queue for money
entries: an entry submitted on a weak mobile signal is lost when the request
fails". The server half is PR 197 (`Transaction.clientId`, spec
`2026-12-10-transaction-client-id-design.md`): a resend with the same id
is answered with the stored entry. This is the client half, stacked on it.

## Problem

The "+" form (page and modal) posts `/api/transactions` once. With no
signal the request fails, the form shows "Failed to fetch" and the entry
exists only in the form; closing it loses the entry. A request that hangs
on a weak signal keeps the button spinning with no end.

## Decisions

1. **A queue of its own, not a new change type in the shopping queue.**
   `src/lib/transactions/entry-queue.ts` (pure state and storage),
   `entry-sync.ts` (send and flush), under
   `money-manager:entry-queue:<userId>` in `localStorage`.
   - Why not the shopping queue: its texts, banner and toasts all say
     "shopping" and link to the list; an entry depends on no shopping
     change, so sharing its order buys nothing; and draft PR 196 (queue
     races) rewrites those files, so extending them now would conflict
     with it. Cost: two senders on a page, two keys sign-out clears; a
     later merge of the two queues is possible but not planned.
   - Shape: `{ entries: QueuedEntry[], failed: FailedEntry[] }`.
     `QueuedEntry` = `{ input: CreateTransactionData & { clientId }, at,
serverErrors?, preview: { accountName, currency } }`; the entry's
     `clientId` is its id in the queue. `FailedEntry` = the same input and
     preview with the server's `message`. Unreadable stored data reads as
     empty, and unreadable entries are dropped (as the shopping queue does).
2. **When an entry waits.** With the browser offline the form queues the
   entry straight away, without a request. Otherwise it sends at once, as
   today, with a `clientId`, and queues the entry with that same id when:
   - the request got no answer: a failed `fetch` or the 10-second time
     limit (`WRITE_TIMEOUT_MS`, the shopping writes' own), which
     `postEntry()` throws as `EntryNoAnswerError`; or
   - the answer is a gateway error, 502, 503 or 504: Vercel's edge or a
     function timeout can answer one after the entry was committed.
     A refusal (4xx) or a 500 is shown as today and the form keeps the
     entry. Entries do not wait behind each other: they are independent
     creates, so a new one is sent at once even while older ones wait.
   - **The id is kept while the entry is the same.** The form remembers
     the id with the values it was sent with; a resubmit of unchanged
     values (a retap after a 500 whose entry was in fact saved) reuses it,
     so the server answers with the stored entry instead of saving it
     twice. Any changed value, a saved entry and a queued one all start a
     fresh `crypto.randomUUID()`, so an id is never reused for another
     entry (PR 197's requirement).
   - A timed-out request may have been saved: its resend is answered 200
     with the stored entry (PR 197), so the balance counts it once.
3. **After queueing**, the form does what a saved entry does (remembers
   the account and category, resets, closes the modal) and toasts "No
   signal: the expense is kept on this phone and sent when the signal is
   back." If storage refuses the write (private mode, full), nothing is
   queued: the form keeps the entry and says the browser cannot keep it.
   The same message shows when there is no signed-in user id to queue
   under (session still loading, or stripped): a failure is never silent.
   No memory-only queue (unlike shopping): an entry that would vanish with
   the tab must not look saved.
4. **Sending.** `EntryQueueSync` in the root layout (signed-in pages
   only) sends the queue on mount, on `online`, on returning to the app
   and every 30 s while something waits, one run at a time across tabs
   (Web Locks, `money-manager:entry-queue`). A run first checks that the
   browser's session (`getSession()`, a fresh `/api/auth/session`) is
   the queue's owner; with another user or none it sends nothing. The
   server keys resends by author, so an entry sent on someone else's
   cookie would miss its stored copy and be saved twice. Then each entry
   that waited when the run started is posted once, in queue order, with
   its `clientId`:
   - 200 or 201 → it leaves the queue (sent).
   - no answer, or 401 (signed out meanwhile) → the run stops; it waits.
   - 5xx → counted, and the run goes on to the next entry; the fifth gives
     it up into `failed` as "may have been saved".
   - other 4xx → it leaves the queue into `failed` as "not saved", with
     the server's message (an account deleted meanwhile).
     Every write is a read-modify-write of the stored queue that touches
     only the entry it settles, and a queue left empty is removed from
     storage rather than saved, so a send that ends after a sign-out cleared
     the queue writes nothing back.
     After a run that sent or refused anything: the accounts and transaction
     queries are invalidated and `countSavedChanges(sent)` runs, so Home and
     other `RefreshOnChange` pages render again.
5. **What the user sees.** Below the top bar, `EntryQueueSync` shows "N
   entries waiting to send" while any wait, and for each failed entry "An
   entry made without signal was not saved: Expense PLN 12.50, Cash: <the
   server's message>" with a Dismiss button (the user can add it again by
   hand). An entry given up after server errors reads instead "An entry
   made without signal may have been saved: …. Check Spending before
   adding it again." with Try again (back into the queue with the same id,
   its error count reset) beside Dismiss. The amount is unsigned,
   `formatMoney` ("Expense PLN 12.50": PLN has no symbol). Waiting entries
   are not drawn into Spending, Home or the account page (parked: needs
   local rows in three lists).
6. **Sign-out.** The confirm counts waiting and failed entries with the
   shopping changes, and a sign-out that went through clears both queues.
   The confirm's text stops saying "shopping": "N changes made without
   signal have not been sent yet. Sign out and drop them?"
   Revised 2026-12-23: an entry the form is still sending counts too, and
   one that gets no answer after the clear is dropped, not kept (the
   store's `generation()`); before, it was written into the cleared queue.
7. **One request helper.** `postEntry()` (`src/lib/transactions/entry-client.ts`)
   posts with the time limit, throws `EntryNoAnswerError` when no answer
   came and `EntryRequestError(message, status)` for a non-OK answer;
   `useCreateTransaction()` and the sender both use it. The hook keeps its
   error toast unless its caller hands it a `queue` function (the form
   only), which it calls from the mutation's own `onError` (revised after
   the branch review: TanStack Query skips per-call callbacks once the
   component unmounts, so a modal closed mid-send lost the entry silently).
   The shopping page's "Log as expense" for a failed trip still toasts
   every failure, now with the time limit, and is not queued (out of
   scope; it sends no `clientId`).
   Revised 2026-12-25: the hook sends once. The client's default retry
   paused while offline or hidden, so the entry reached the queue only
   once the app was back online and open.
8. **Double taps.** The form drops a submit whose values equal the entry
   it just saved or queued (a second tap already on its way); a reset
   form starts with a new date, so a deliberate second entry differs.

## Not covered

- Transfers, edits and deletes are not queued.
- Another tab's enqueue landing between a sender's read and write of the
  queue can be lost (`localStorage` has no cross-tab transaction); the
  shopping queue has the same window. Each settle is one synchronous
  read-modify-write with no await inside, so the window is that single
  task, in two tabs at once.
- Entries stay in a shared browser when the session ends without a
  sign-out (expiry, an email taken off the allow-list): a 401 keeps them
  waiting. The shopping queue has the same gap. An entry queued in a tab
  that still shows a user another tab signed out of stays under that
  user's key until they sign in again.
- An entry deleted on another device while its resend waits is created
  again (PR 197's spec, "What it does not cover").

## Acceptance criteria

- Offline, or with no answer or a 502–504 to the first send, the entry waits in storage with the
  id it was sent with, the form resets and closes, and the next send that
  gets an answer stores it once.
- A resubmit of unchanged values after a 500 sends the same id; a changed
  value sends a new one.
- A 4xx on resend moves it to the failed list ("not saved", Dismiss); a 5xx
  is retried without holding back the others and given up on the fifth
  ("may have been saved", Try again and Dismiss).
- A run whose session user is not the queue's owner sends nothing.
- Sign-out counts and clears waiting entries; a send finishing after the
  clear writes nothing back.
- `yarn test`, lint, format, type-check and build pass.
