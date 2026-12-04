import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getPendingTrips } from '@/lib/queries/shopping-trips';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { finishTrip } from '@/lib/shopping/trips';
import { finishTripValidator } from '@/lib/validators/shopping.validator';
import { NextResponse } from 'next/server';

/** Trips still waiting for their receipt ("Receipts to enter"). */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    return NextResponse.json(await getPendingTrips(session.user.householdId));
  } catch (error) {
    return handleShoppingError(error, 'fetching pending trips');
  }
}

/**
 * Finishes a trip: 201 `{ id }`, or 200 `{ id }` for a `clientId` the
 * household already has (a resend).
 */
export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const body = await readJsonBody(request);
    if (body === undefined) return invalidJson();
    const input = finishTripValidator.parse(body);
    const { tripId, created } = await finishTrip(db, {
      householdId: session.user.householdId,
      userId: session.user.id,
      input,
    });
    return NextResponse.json({ id: tripId }, { status: created ? 201 : 200 });
  } catch (error) {
    return handleShoppingError(error, 'finishing a trip');
  }
}
