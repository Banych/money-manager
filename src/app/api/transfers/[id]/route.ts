import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getTransfer } from '@/lib/queries/transfers';
import {
  invalidJson,
  transferErrorResponse,
  unauthorized,
} from '@/lib/transfers/responses';
import { deleteTransfer, updateTransfer } from '@/lib/transfers/transfers';
import { editTransferValidator } from '@/lib/validators/transfer.validator';
import { NextRequest, NextResponse } from 'next/server';

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const transfer = await getTransfer(id, session.user.householdId);
    if (!transfer) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json(transfer);
  } catch (error) {
    return transferErrorResponse(error, 'fetching transfer');
  }
}

/** Edit both sides: the amounts, the date or the note (accounts are fixed). */
export async function PUT(req: NextRequest, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();

    let body;
    try {
      body = await req.json();
    } catch {
      return invalidJson();
    }
    const input = editTransferValidator.parse(body);
    const transfer = await updateTransfer(db, {
      householdId: session.user.householdId,
      id,
      input,
    });
    return NextResponse.json(transfer);
  } catch (error) {
    return transferErrorResponse(error, 'updating transfer');
  }
}

/** Delete both sides and the link. */
export async function DELETE(_req: NextRequest, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    await deleteTransfer(db, { householdId: session.user.householdId, id });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return transferErrorResponse(error, 'deleting transfer');
  }
}
