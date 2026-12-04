# Shopping price comparison — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spec flow 5: for a kind, every product's latest unit price per
shop, cheapest first, per currency, with tag filters; for a product, its
price rows linking to their trip; a prices index to reach them; and tag
entry on the product page (deferred here from the trips PR).

**Architecture:** Read helpers in `src/lib/queries/shopping-prices.ts` over
a pure ranking in `src/lib/shopping/compare.ts`; server pages
`/shopping/prices`, `/shopping/kinds/[id]`, `/shopping/products/[id]`; one
write, `PATCH /api/shopping/products/[id]` `{ tags }`.

**Spec:** `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`
(flow 5, "Rules the model carries"). Builds on `feat/shopping-export`.

## Global Constraints

- Only priced lines with a quantity and a unit, whose payment still exists,
  count; prices compare only within one currency and one unit base (kg, L,
  pieces); dates are the expense's.
- A product's "latest" price at a shop is its newest such line there.
- Tags are normalised (`normalizeName`), empty ones dropped, each once, at
  most 10 of at most 30 characters; the tag filter matches case-insensitively.
- Household scoping on every read and the write (404 otherwise).

## Review Focus

1. **Two currencies** never appear in one ranking.
2. **kg and pieces** for one kind are ranked separately.
3. **A product bought twice at one shop** shows only its newest price there.
4. **A tag filter** keeps only products carrying that tag, any case.
5. **Another household's kind or product id** is a 404 page, not data.

---

### Task 1: Ranking (pure)

`rankLatestPrices(rows)`: rows `{ productId, brand, name, tags, shopName,
currency, date, unitPrice: { value, per } }` → groups keyed by currency and
base, each sorted by unit price ascending then newest date, keeping only
the newest row per product and shop. `filterByTag(groups, tag)`.
Tests for Review Focus 1–4.

### Task 2: Reads

`getPriceKinds(householdId)` (kinds that have priced lines, by name, with
their best unit price per currency and base), `getKindComparison
(householdId, kindId)` (null for another household's kind), `getProduct
History(householdId, productId)` (null likewise; rows newest first with
shop, date, quantity, unit, price, unit price, trip id). Tests with mocked
`db`.

### Task 3: Tag write

`productTagsValidator` and `PATCH /api/shopping/products/[id]` (household
check; 404; 400; 200 with the saved tags). Tests.

### Task 4: Pages

`/shopping/prices` (index), `/shopping/kinds/[id]` (tag chips as `?tag=`
links; each row links to its product), `/shopping/products/[id]` (history,
each row linking to its trip; a tags editor). A "Prices" link on
`/shopping`; the receipt's kind names link to their kind page.

### Task 5: Verify, real target, docs, review loop

As before.
