# Transfers A2 (writes and routes), 2026-12-07

Branch `feat/transfers-api`, Tasks 5–8 of
`docs/superpowers/plans/2026-12-07-transfers.md`, cut from `master` after
A1 (PR 168) merged. No migration: A1's table is on `prod` and `nonprod`.

## Real run on `nonprod`

`yarn build`, then `next start -p 3101` from this worktree (the database URLs
exported from `.env` by a small script, with
`connect_timeout=30&pool_timeout=60`), and a node script calling the API with
a `next-auth.session-token` minted with the local `NEXTAUTH_SECRET` for the
allowlisted user, `tz=Europe/Warsaw`. Household figures were read through
the API (the week strip, the unfiltered list's day totals, the Expenses
list) and through `getCategoryTotals()`/`getTransactionTotals()` loaded
with jiti against the same database (Home's and the report's figures).
Started from the seed's accounts; everything added was deleted.

Transfers between the seed accounts (29 checks, all passed):

```
PASS signed in
before {"cash":106.2,"bank":7012.65}
PASS POST transfer 201 201 {"id":"cmxddiaj50005s6j6esh6136u","date":"2026-12-07T14:35:15.449Z","description":"smoke transfer","by":"Vladislav","out":{"transactionId":"cmxddiaes0001s6j6eceu6l6x","accountId":"cseedaccountcash","accountName":"Cash (seed)","currency":"EUR","amount":10},"in":{"transactionId":"cmxddiahm0003s6j6kki667bt","accountId":"cseedaccountbank","accountName":"Bank (seed)","currency":"EUR","amount":10}}
PASS both sides 10
PASS balances moved by 10 {"cash":96.2,"bank":7022.65}
PASS week strip unchanged
PASS household day totals unchanged
PASS Expenses list unchanged
PASS report/Home category totals unchanged
PASS Home month totals unchanged
PASS unfiltered list shows both sides
PASS list rows carry the transfer [{"id":"cmxddiaj50005s6j6esh6136u","direction":"in","otherAccountName":"Cash (seed)"},{"id":"cmxddiaj50005s6j6esh6136u","direction":"out","otherAccountName":"Bank (seed)"}]
PASS account's own list shows its side
PASS PUT side 409 TransferSide {"status":409,"json":{"error":"TransferSide","transferId":"cmxddiaj50005s6j6esh6136u"}}
PASS DELETE side 409 TransferSide {"status":409,"json":{"error":"TransferSide","transferId":"cmxddiaj50005s6j6esh6136u"}}
PASS PUT transfer 12 → 200, both 12 {"status":200,"json":{"id":"cmxddiaj50005s6j6esh6136u","date":"2026-12-07T14:35:15.449Z","description":"smoke transfer","by":"Vladislav","out":{"transactionId":"cmxddiaes0001s6j6eceu6l6x","accountId":"cseedaccountcash","accountName":"Cash (seed)","currency":"EUR","amount":12},"in":{"transactionId":"cmxddiahm0003s6j6kki667bt","accountId":"cseedaccountbank","accountName":"Bank (seed)","currency":"EUR","amount":12}}}
PASS balances moved by 12 {"cash":94.2,"bank":7024.65}
PASS same-currency received mismatch 400 {"status":400,"json":{"error":"Both sides of a transfer in one currency move the same amount"}}
PASS GET transfer 200
PASS mixed currency without received 400 {"status":400,"json":{"error":"Type the amount received in PLN"}}
PASS mixed currency with received 201 {"status":201,"json":{"id":"cmxddiifc000bs6j60218sxsx","date":"2026-12-07T14:35:15.449Z","description":null,"by":"Vladislav","out":{"transactionId":"cmxddiiag0007s6j65owy0x15","accountId":"cseedaccountcash","accountName":"Cash (seed)","currency":"EUR","amount":10},"in":{"transactionId":"cmxddiidi0009s6j6g98cr6na","accountId":"cseedaccountpln","accountName":"Savings (seed)","currency":"PLN","amount":42.5}}}
PASS PLN moved by 42.50
PASS same account 400 {"toAccountId":["Pick two different accounts"]}
PASS DELETE transfer 204 204
PASS DELETE transfer 204 204
PASS GET deleted 404
PASS balances back {"cash":106.2,"bank":7012.65,"pln":5210.01}
PASS household figures as before
PASS no transfer rows left
PASS no smoke entries left
ALL PASS
EXIT=0
```

A half transfer (17 checks, all passed): a temporary EUR account took a
transfer of 5 from "Bank (seed)", was set to zero and deleted; the SetNull
cascade left the bank's side as a half transfer.

```
PASS temp account 201 201
PASS transfer to temp 201 201
PASS temp set to zero 200
PASS temp account deleted 204 204
PASS half transfer: in side gone, out side kept {"id":"cmxddj9ff000js6j69xu6nf1x","date":"2026-12-07T14:36:00.833Z","description":"smoke half","by":"Vladislav","out":{"transactionId":"cmxddj9cf000fs6j63s4xyss0","accountId":"cseedaccountbank","accountName":"Bank (seed)","currency":"EUR","amount":5},"in":null}
PASS Transfer row inId null (SetNull)
PASS remaining side still left out of household figures
PASS list row names a deleted account as null {"id":"cmxddj9ff000js6j69xu6nf1x","direction":"out","otherAccountName":null}
PASS remaining side still refused 409
PASS half transfer edit 200, out 3 {"id":"cmxddj9ff000js6j69xu6nf1x","date":"2026-12-07T14:36:00.833Z","description":"smoke half","by":"Vladislav","out":{"transactionId":"cmxddj9cf000fs6j63s4xyss0","accountId":"cseedaccountbank","accountName":"Bank (seed)","currency":"EUR","amount":3},"in":null}
PASS Bank moved by 3
PASS half transfer refuses receivedAmount 400 {"error":"The other side of this transfer is gone"}
PASS half transfer delete 204
PASS Bank back
PASS household figures as before
PASS no transfer rows left
PASS no smoke account left
ALL PASS
EXIT=0
```

Not exercised on a real database: two writes racing (a transfer edit
against an account delete, the 409 `TransferChanged`). The unit tests pin
the lock order and both race answers by call order; Postgres's own
behaviour under that race is unobserved.
