# Account delete checks the entry count the dialog showed

Date: 2026-12-23. Status: self-approved overnight (an Opus review
confirmed the contract and the locking; its findings on the dialog, the hook,
the docs and the tests are worked in below). Vlad accepted it the same day, with
one change: a refusal also shows as a toast.

## Problem

Deleting an account deletes its entries with it (`onDelete: Cascade`) and
cannot be undone. The delete dialog says how many entries will go, but it
reads that number when the page renders. Entries the partner adds afterwards
are not in it. `DELETE /api/accounts/[id]` refuses only a balance that is not
zero, so new entries that net to zero (a salary and the rent, a transfer in
and a transfer out) are deleted without anyone having been told. On an
account that had no entries it takes one tap, because the name is asked for
only when there are entries.

## Contract

`DELETE /api/accounts/[id]?entries=<n>`: `n` is the number of entries the
person was shown, digits only. It is required.

| Case                                               | Answer                                                        |
| -------------------------------------------------- | ------------------------------------------------------------- |
| `entries` missing or not a whole number, 0 or more | 400 `{ error: <a sentence that says to reload the page> }`    |
| Account gone, or another household's               | 404, as today                                                 |
| Balance not zero                                   | 409 `{ error: 'NonZeroBalance', message, balance }`, as today |
| Balance zero, count differs from `n`               | 409 `{ error: 'EntriesChanged', message, entryCount }`        |
| Balance zero, count equals `n`                     | 204, account and entries deleted                              |

Checked in this order: 401, 400 (before any read or lock), 404, then the
two 409s.

- **Under the lock.** The count is read after `lockAccountForDelete()`, in
  the same `db.$transaction` as the delete. That function ends holding the
  account row `FOR UPDATE`, which every insert into the account waits for
  (the foreign key takes `FOR KEY SHARE`), and so does a move into it. Under
  READ COMMITTED the count is a new statement with a new snapshot, so it
  includes everything committed before the lock was granted. The lock order
  does not change and the count takes no lock.
- **Any difference refuses**, fewer entries too: the dialog's sentence was
  wrong either way, and asking again costs one tap or the name.
- **The balance is checked first**, so an account that cannot be deleted
  says so instead of asking for a new confirmation.
- **Required, not optional.** An optional parameter would leave the old
  behaviour open to any caller that forgets it. The dialog is the only caller
  in the code; the smoke-check cleanup recipe in `docs/code-map/data.md` is
  the other, and gets `?entries=0` once its entries are gone. A tab left open across the deploy gets the 400 and its sentence
  until it is reloaded, and nothing is deleted.
- **A query parameter, not a body:** a body on `DELETE` has no defined
  meaning in HTTP and some intermediaries drop it.

## Dialog

- The count is taken when the dialog opens and stays fixed while it is open.
  A background refresh of the page (`RefreshOnChange`) cannot change the
  sentence under a name already typed.
- On `EntriesChanged` the dialog stays open, shows the count from the answer,
  clears the typed name, and says "The entries on this account have changed.
  Check what will be deleted and confirm again." (true for a new count of 0
  too). It calls
  `router.refresh()` itself, because `RefreshOnChange` reacts only to a
  mutation that succeeds, and the hook invalidates the entry lists, which
  `router.refresh()` does not touch (React Query, fresh for five minutes).
  The next confirm sends the new count.
- An account that had no entries and now has some asks for the name.
- The hook's variable becomes `{ id, entryCount }`, and a refusal reaches the
  dialog as `AccountEntriesChangedError` with the new count. The hook shows its
  sentence as a toast too, as for every other failed delete: the dialog may be
  closed (Escape) or left (Back) before the answer comes.
- Escape closes the dialog while the delete runs, and does not cancel it. The
  dialog always opens with no typed name and no old error.
- The delete is not retried (`retry: false`; the app's default is one retry): a
  refusal would only come later, and after a delete whose answer was lost the
  retry would say the account is not found.
- The other errors read as they do today, except that a 409 whose body names
  no known code gives the generic sentence, not the one about the balance.
  `EntriesChanged` without a count says to reload the page.

## Not covered

One entry deleted and another added between opening and confirming leaves the
count equal, and the delete goes ahead. So do one entry moved out and another
moved in, and edited amounts that still leave the balance at zero. Comparing ids or a timestamp would
catch it; for a household of two it is not worth the larger contract.
Undo and soft delete stay parked (`docs/parking-lot.md`, 2026-11-11).

## Tests

- Route: each row of the table; the count is read after the lock and on the
  transaction's client; neither refusal deletes anything.
- Helpers: the 409 with `EntriesChanged` and the one with `NonZeroBalance`
  give different sentences; a malformed body falls back to the generic one.
- End to end (`e2e/accounts.spec.ts`, local `next start`): an account with no
  entries, its page open, two entries that net to zero added through the
  API, then Delete: the dialog refuses, shows 2 entries and asks for the
  name. With the name typed and two more entries added, a page refresh
  (`visibilitychange`) leaves the sentence and the name as they were; the
  next confirm is refused, shows 4 entries and an empty name field. Two more
  entries, and Escape during a held delete: the toast shows the refusal and the
  dialog opens again with 6 entries; typing the name deletes the account. A
  second test goes Back during a held delete and sees the toast. The first
  refused delete is sent once. Afterwards every account named `e2e <digits>` is
  removed, its entries first, so a failed run leaves nothing.

## Docs

`docs/code-map/data.md` (the delete, the cleanup recipe),
`docs/api-documentation.md`, `docs/testing.md` (the accounts test is no
longer read-only), and the parking-lot row goes.
