import { ShoppingNotFoundError } from '@/lib/shopping/errors';
import { findOrCreateKind } from '@/lib/shopping/kinds';
import { findOrCreateProduct } from '@/lib/shopping/products';
import { lockTripForWrite, type TripClient } from '@/lib/shopping/trips';
import { roundToCents } from '@/lib/transactions/balance';
import type {
  AddLineData,
  UpdateLineData,
} from '@/lib/validators/shopping.validator';

const lineNotFound = () => new ShoppingNotFoundError('Line not found');

const roundPrice = (price: number | null) =>
  price === null ? null : roundToCents(price);

/**
 * Saves one receipt line (spec flow 4, each line on its own). A brand and
 * name pick the product under the line's kind, found or created on `db`
 * before the write; the write itself runs under the trip's lock, so it
 * cannot land after an undo has deleted the trip.
 */
export async function updateLine(
  db: TripClient,
  householdId: string,
  lineId: string,
  data: UpdateLineData
): Promise<void> {
  const line = await db.purchaseLine.findFirst({
    where: { id: lineId, householdId },
    select: { tripId: true, product: { select: { kindId: true } } },
  });
  if (!line) throw lineNotFound();

  const productId =
    data.brand !== undefined
      ? (
          await findOrCreateProduct(db, householdId, line.product.kindId, {
            brand: data.brand,
            name: data.name,
            tags: data.tags,
          })
        ).id
      : undefined;

  await db.$transaction(async (tx) => {
    if (!(await lockTripForWrite(tx, line.tripId, householdId))) {
      throw lineNotFound();
    }
    const { count } = await tx.purchaseLine.updateMany({
      where: { id: lineId, tripId: line.tripId, householdId },
      data: {
        ...(productId !== undefined ? { productId } : {}),
        ...(data.quantity !== undefined ? { quantity: data.quantity } : {}),
        ...(data.unit !== undefined ? { unit: data.unit } : {}),
        ...(data.price !== undefined ? { price: roundPrice(data.price) } : {}),
      },
    });
    if (count === 0) throw lineNotFound();
  });
}

/**
 * Removes a receipt line, under the trip's lock, and puts back on the list,
 * unticked, every row that went into it (`purchaseLineId`): they were not
 * bought. The rows go back before the line is deleted, since the foreign
 * key's SET NULL would erase the link; a line already gone rolls both back.
 */
export async function deleteLine(
  db: TripClient,
  householdId: string,
  lineId: string
): Promise<void> {
  const line = await db.purchaseLine.findFirst({
    where: { id: lineId, householdId },
    select: { tripId: true },
  });
  if (!line) throw lineNotFound();
  await db.$transaction(async (tx) => {
    if (!(await lockTripForWrite(tx, line.tripId, householdId))) {
      throw lineNotFound();
    }
    await tx.shoppingListItem.updateMany({
      where: { purchaseLineId: lineId, tripId: line.tripId, householdId },
      data: {
        tripId: null,
        checkedAt: null,
        checkedById: null,
        purchaseLineId: null,
      },
    });
    const { count } = await tx.purchaseLine.deleteMany({
      where: { id: lineId, tripId: line.tripId, householdId },
    });
    if (count === 0) throw lineNotFound();
  });
}

/**
 * Adds a receipt line for something that was not on the list: its kind (a
 * new one with the category sent, as on the list) and product are found or
 * created on `db` first, then the line is created
 * under the trip's lock. Answers the new line's id.
 */
export async function addLine(
  db: TripClient,
  householdId: string,
  tripId: string,
  data: AddLineData
): Promise<string> {
  let kindId: string;
  if (data.kindName !== undefined) {
    kindId = (
      await findOrCreateKind(db, householdId, data.kindName, data.categoryId)
    ).id;
  } else {
    const kind = await db.productKind.findFirst({
      where: { id: data.kindId, householdId },
      select: { id: true },
    });
    if (!kind) throw new ShoppingNotFoundError('Kind not found');
    kindId = kind.id;
  }
  const product = await findOrCreateProduct(db, householdId, kindId, {
    brand: data.brand,
    name: data.name,
    tags: data.tags,
  });

  return db.$transaction(async (tx) => {
    if (!(await lockTripForWrite(tx, tripId, householdId))) {
      throw new ShoppingNotFoundError('Trip not found');
    }
    const line = await tx.purchaseLine.create({
      data: {
        householdId,
        tripId,
        productId: product.id,
        quantity: data.quantity,
        unit: data.unit,
        price: data.price === undefined ? undefined : roundToCents(data.price),
      },
    });
    return line.id;
  });
}
