# Transfers saved once: `clientId` on `POST /api/transfers`

Date: 2026-12-25. Status: **approved by Vlad on 2026-12-25**.

## Problem

A transfer whose answer is lost is saved again. Two causes, both reproduced
by failing tests on this branch:

- React Query resends every mutation once (`src/lib/query-client.ts`), and
  `useCreateTransfer()` does not opt out: one tap, 2 transfers.
- `POST /api/transfers` takes no id, so a second tap after the error creates
  another: 3 transfers with the automatic resend.

Each extra transfer moves the money again in both accounts' balances.

## Approaches

Both stop the automatic resend.

1. **Only stop the resend.** One tap saves once. A second tap after "could
   not be saved" still saves twice, and that tap is the natural reaction.
2. **Also send an id (recommended).** The second tap is answered with the
   stored transfer. It reuses what entries already do.

## Decisions

1. **Where the id is kept.** On the transfer's outgoing entry, in the existing
   `Transaction.clientId` (unique per author). The incoming entry gets none:
   the same id twice would break that rule. **No migration.**
2. **Body.** `createTransferValidator` takes an optional `clientId` (the shared
   schema, 1 to 64 characters). Without one the route behaves as today, so an
   app version still open on a phone keeps working.
3. **Route**, as for entries:
   - The lookup finds the household's transfer whose outgoing entry has this
     author and this id. Found: **200** with the transfer as it is now, nothing
     written.
   - Not found: created as today, **201**.
   - Two sends at once: the loser hits the unique violation (P2002). The route
     catches it outside `db.$transaction`, looks up again on `db` and answers 200. Lock order does not change.
   - P2002 and still no transfer (the id belongs to an ordinary entry):
     rethrown, 500, nothing saved. The app cannot cause it, since every new
     submit makes a fresh UUID.
4. **Form.**
   - The id is kept while the values are unchanged and is fresh after any
     change or a save (`entryClientId()`). A second tap within 2 s of a save,
     with the same values, is dropped (`isRepeatTap()`).
   - The hook sends once (`ENTRY_SEND_OPTIONS`) and gives up after 10 s
     (`WRITE_TIMEOUT_MS`), like entries.
   - With no answer, or a 502 to 504, the form keeps its values and says: "No
     answer from the server. The transfer may have been saved. Tap Move money
     again without changing anything: it will not be saved twice."

5. **Closed form** (added after the review). A dialog closed while its transfer
   is still sending shows a failure as a toast. With no answer it says to check
   the account before adding the transfer again. After no answer the
   lists and the server-rendered balances are refreshed too, once a request gets
   through: refreshing a page with no network would load it and drop the form.
   The error text sits in the button bar, which used to cover it on a phone. The "Moved" toast
   also shows when the dialog was closed.

6. **A save hidden behind an error** (added 2026-12-26, approved by Vlad).
   Prisma fails a transaction whose commit outlasts its 5 s limit (P2028) or
   whose connection drops (P1017), although Postgres has saved it. Reproduced
   on `nonprod`: the transfer was saved, the route answered 500, and
   entering it again moved the money twice.
   - After any failed create the route looks the id up again on `db`: found,
     200 with the transfer, and the error is logged. Not found, or the lookup
     fails too: the error's own status, as before.
     `POST /api/transactions` does the same.
   - The form treats any 5xx as no answer (decisions 4 and 5), and the message
     now covers both: "The server did not confirm the transfer. It may have
     been saved. Tap Move money again without changing anything: it will not
     be saved twice."

## Not covered

- A commit still running when the lookup reads: it is missed and answered 500.
  A transfer's form then says it may have been saved; an ordinary entry's still
  says it failed.
- **Changing a field after a lost answer**, or leaving the form and filling it
  in again: that is a new id, so both transfers are saved. Entries behave the
  same way when edited; the message above is the guard.
- A transfer deleted before its resend arrives is created again, as for
  entries.
- Keeping a transfer made offline and sending it later: a separate item. With
  no signal the form shows the message at once.
- Editing and deleting a transfer: repeating either gives the same result.

## Acceptance criteria

- One tap whose answer is lost saves one transfer.
- A second tap with unchanged values, after any number of lost answers, still
  leaves one transfer, and the form reports it as saved.
- Two sends of one id at the same time leave one transfer; both answers carry
  it.
- A request without a `clientId` works as before; one of 0 or more than 64
  characters answers 400.
