import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  invalidJson,
  transferErrorResponse,
  unauthorized,
} from '@/lib/transfers/responses';
import { createTransfer } from '@/lib/transfers/transfers';
import { createTransferValidator } from '@/lib/validators/transfer.validator';
import { NextRequest, NextResponse } from 'next/server';

/** Record money moved between two of the household's accounts. */
export async function POST(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();

    let body;
    try {
      body = await req.json();
    } catch {
      return invalidJson();
    }
    const input = createTransferValidator.parse(body);
    // The household and the recorder come from the session, never the body.
    const transfer = await createTransfer(db, {
      householdId: session.user.householdId,
      userId: session.user.id,
      input,
    });
    return NextResponse.json(transfer, { status: 201 });
  } catch (error) {
    return transferErrorResponse(error, 'creating transfer');
  }
}
