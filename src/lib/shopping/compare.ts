import type { UnitBase } from '@/lib/shopping/prices';

/** One priced purchase of a product, as the comparison reads it. */
export interface PriceRow {
  productId: string;
  brand: string | null;
  name: string | null;
  tags: string[];
  shopName: string;
  currency: string;
  /** The expense's date (ISO). */
  date: string;
  unitPrice: { value: number; per: UnitBase };
}

/** Prices that compare: one currency and one unit base. */
export interface PriceGroup {
  currency: string;
  per: UnitBase;
  rows: PriceRow[];
}

/**
 * The comparison for a kind (spec flow 5): rows grouped by currency and unit
 * base (never compared across either), only each product's newest price at
 * each shop, cheapest first, a tie going to the newer price.
 */
export function rankLatestPrices(rows: PriceRow[]): PriceGroup[] {
  const groups = new Map<string, PriceGroup>();
  const newest = new Map<string, { group: PriceGroup; row: PriceRow }>();
  for (const row of rows) {
    const groupKey = `${row.currency}|${row.unitPrice.per}`;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        currency: row.currency,
        per: row.unitPrice.per,
        rows: [],
      });
    }
    const key = JSON.stringify([groupKey, row.productId, row.shopName]);
    const kept = newest.get(key);
    // Newest wins; on the same date (two packs on one receipt) the cheaper
    // does, so the result never depends on the order rows arrive in.
    if (
      !kept ||
      row.date > kept.row.date ||
      (row.date === kept.row.date &&
        row.unitPrice.value < kept.row.unitPrice.value)
    ) {
      newest.set(key, { group: groups.get(groupKey)!, row });
    }
  }
  for (const { group, row } of newest.values()) group.rows.push(row);
  for (const group of groups.values()) {
    group.rows.sort(
      (a, b) =>
        a.unitPrice.value - b.unitPrice.value ||
        b.date.localeCompare(a.date) ||
        a.productId.localeCompare(b.productId) ||
        a.shopName.localeCompare(b.shopName)
    );
  }
  // A fixed block order too: currency, then unit.
  return [...groups.values()]
    .filter((group) => group.rows.length > 0)
    .sort(
      (a, b) =>
        a.currency.localeCompare(b.currency) || a.per.localeCompare(b.per)
    );
}

/** Only the products carrying `tag` (any case); empty groups go. */
export function filterByTag(groups: PriceGroup[], tag: string): PriceGroup[] {
  const wanted = tag.trim().toLowerCase();
  if (wanted === '') return groups;
  return groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) =>
        row.tags.some((t) => t.toLowerCase() === wanted)
      ),
    }))
    .filter((group) => group.rows.length > 0);
}
