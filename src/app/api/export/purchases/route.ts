import { getAuthSession } from '@/lib/auth';
import { csvDownload, toCsv } from '@/lib/csv';
import { db } from '@/lib/db';
import { internalError } from '@/lib/shopping/errors';
import { NextResponse } from 'next/server';

const HEADERS = [
  'id',
  'date',
  'shop',
  'kind',
  'category',
  'brand',
  'product',
  'tags',
  'quantity',
  'unit',
  'price',
  'currency',
  'tripId',
  'transactionId',
] as const;

/**
 * The household's purchase lines (the price history) as CSV: one row per
 * receipt line, dated by its expense (or its trip when the payment was
 * deleted), with the price in the expense's currency.
 */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const lines = await db.purchaseLine.findMany({
      where: { householdId: session.user.householdId },
      select: {
        id: true,
        quantity: true,
        unit: true,
        price: true,
        tripId: true,
        product: {
          select: {
            brand: true,
            name: true,
            tags: true,
            kind: {
              select: { name: true, category: { select: { name: true } } },
            },
          },
        },
        trip: {
          select: {
            createdAt: true,
            shop: { select: { name: true } },
            transaction: {
              select: {
                id: true,
                date: true,
                account: { select: { currency: true } },
              },
            },
          },
        },
      },
      orderBy: [
        { trip: { createdAt: 'asc' } },
        { tripId: 'asc' },
        { id: 'asc' },
      ],
    });

    const rows = lines.map((line) => [
      line.id,
      line.trip.transaction?.date ?? line.trip.createdAt,
      line.trip.shop.name,
      line.product.kind.name,
      line.product.kind.category?.name,
      line.product.brand,
      line.product.name,
      line.product.tags.join('; '),
      // A quantity is not money: up to 3 decimals, never the money format.
      line.quantity === null ? null : line.quantity.toNumber(),
      line.unit,
      line.price,
      line.trip.transaction?.account.currency,
      line.tripId,
      line.trip.transaction?.id,
    ]);

    return csvDownload('purchases', toCsv(HEADERS, rows));
  } catch (error) {
    return internalError(error, 'exporting purchase lines');
  }
}
