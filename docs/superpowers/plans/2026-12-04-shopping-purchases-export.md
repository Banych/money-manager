# Purchase lines CSV export — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The household's purchase lines (the price history) as a CSV
download from the profile menu, beside accounts and transactions.

**Architecture:** `GET /api/export/purchases` in
`src/app/api/export/purchases/route.ts`, shaped like the transactions
export: `getAuthSession()`, one household-scoped query, `toCsv` and
`csvDownload` from `src/lib/csv.ts`; a menu link in
`src/components/profile/profile-dropdown.tsx`.

**Spec:** `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`
(Constraints: "the CSV export gains a purchase-lines file when slice 1
ships"). Builds on `feat/shopping-offline`.

## Global Constraints

- Columns, in order: id, date, shop, kind, category, brand, product,
  tags, quantity, unit, price, currency, tripId, transactionId.
- `date` is the expense's date, else the trip's creation (payment
  deleted); `currency` is empty without a payment.
- `price` is a `Decimal` cell (two decimals); `quantity` is written with
  up to 3 decimals as a number (never through the money format); tags are
  joined with `; `; text cells keep `csvCell`'s formula guard.
- Ordered by when the trip was made, then trip, then line id (a line
  whose payment was deleted has no expense date to sort by); only the
  household's lines.

## Review Focus

1. **A quantity of 0.125** must export as `0.125`, not `0.13`.
2. **A brand starting with `=`** must export as text (`'=...`).
3. **A line whose payment was deleted** exports with an empty currency
   and the trip's date.

---

### Task 1: The export route

- [ ] Failing tests in `src/tests/api/export.purchases.route.test.ts`: 401;
      the household filter (`where: { householdId }`); header row; a full
      row; the three Review Focus cases; BOM and CRLF as the other exports.
- [ ] Implement; tests pass; commit `feat(shopping): export purchase lines as CSV`.

### Task 2: Menu link, docs, verify, review

- [ ] "Purchases (CSV)" in the profile menu, beside the others.
- [ ] CLAUDE.md data-export bullet names the third file.
- [ ] lint, format, tsc, tests in parallel; build alone; a download on
      `nonprod` with a minted cookie (header and one smoke row), cleaned up.
- [ ] Whole-branch review until it approves with no findings.
