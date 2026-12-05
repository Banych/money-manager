import type { QuantityUnit } from '@/generated/prisma';
import { dimensionOf, sumQuantities } from '@/lib/shopping/quantities';

/** A list row a trip took, as `finishTrip()` reads it. */
export interface TripRow {
  id: string;
  kindId: string;
  productId: string | null;
  quantity: number | null;
  unit: QuantityUnit | null;
}

/** One receipt line to create, with the rows that go into it. */
export interface MergedLine {
  productId: string;
  quantity: number | null;
  unit: QuantityUnit | null;
  itemIds: string[];
}

/**
 * The key that tells a trip's lines apart: within one product there is one
 * line per dimension, or a single line without a unit.
 */
export const lineKey = (line: {
  productId: string;
  unit: QuantityUnit | null;
}) => `${line.productId}:${line.unit ?? ''}`;

/**
 * A trip's rows as receipt lines (recipes spec, flow 4): one per kind and
 * product (a row without a product counts as its kind's "unspecified" one,
 * from `unspecified`) and dimension, quantities summed with
 * `sumQuantities()`. Rows without a quantity join the group's first line;
 * a group where no row has one makes one line without a quantity. Groups
 * come out in the order of their first row.
 */
export function mergeTripRows(
  rows: TripRow[],
  unspecified: Map<string, string>
): MergedLine[] {
  const groups = new Map<string, TripRow[]>();
  for (const row of rows) {
    const productId = row.productId ?? unspecified.get(row.kindId);
    if (!productId) {
      throw new Error(`No unspecified product for kind ${row.kindId}`);
    }
    const group = groups.get(productId);
    if (group) group.push(row);
    else groups.set(productId, [row]);
  }

  const lines: MergedLine[] = [];
  for (const [productId, group] of groups) {
    const sums = sumQuantities(group);
    if (sums.length === 0) {
      lines.push({
        productId,
        quantity: null,
        unit: null,
        itemIds: group.map((row) => row.id),
      });
      continue;
    }
    const byDimension = sums.map((sum) => ({
      productId,
      quantity: sum.quantity,
      unit: sum.unit,
      itemIds: [] as string[],
    }));
    for (const row of group) {
      const line =
        row.quantity !== null && row.unit !== null
          ? byDimension.find(
              (candidate) =>
                dimensionOf(candidate.unit) === dimensionOf(row.unit!)
            )!
          : byDimension[0];
      line.itemIds.push(row.id);
    }
    lines.push(...byDimension);
  }
  return lines;
}
