import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { findTransferByClientId } from '@/lib/queries/transfers';
import { isUniqueViolation } from '@/lib/shopping/errors';
import {
  invalidJson,
  transferErrorResponse,
  unauthorized,
} from '@/lib/transfers/responses';
import { createTransfer } from '@/lib/transfers/transfers';
import { createTransferValidator } from '@/lib/validators/transfer.validator';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Record money moved between two of the household's accounts. One carrying a
 * `clientId` its author already used is answered with the stored transfer
 * (200) and nothing is written, so a resend after a lost answer moves the
 * money once (transfer clientId spec).
 */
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
    const { householdId, id: userId } = session.user;
    const { clientId } = input;
    const findStored = async () =>
      clientId === undefined
        ? null
        : findTransferByClientId({ householdId, userId, clientId });

    const stored = await findStored();
    if (stored) return NextResponse.json(stored, { status: 200 });

    try {
      const transfer = await createTransfer(db, { householdId, userId, input });
      return NextResponse.json(transfer, { status: 201 });
    } catch (error) {
      // A concurrent send of the same transfer won the insert. The violation
      // aborted that transaction, so the re-read runs on db, outside it.
      if (!isUniqueViolation(error)) throw error;
      const winner = await findStored();
      if (!winner) throw error;
      return NextResponse.json(winner, { status: 200 });
    }
  } catch (error) {
    return transferErrorResponse(error, 'creating transfer');
  }
}
