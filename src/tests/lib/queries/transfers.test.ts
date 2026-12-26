import { Prisma } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => ({
  db: { transfer: { findFirst: vi.fn() } },
}));
vi.mock('@/lib/db', () => ({ db }));

import { findTransferByClientId } from '@/lib/queries/transfers';

const args = { householdId: 'h1', userId: 'u1', clientId: 'c1' };

beforeEach(() => {
  db.transfer.findFirst.mockReset();
});

describe('findTransferByClientId', () => {
  it("reads the household's transfer by its author's id on the outgoing side", async () => {
    db.transfer.findFirst.mockResolvedValue({
      id: 'tr1',
      user: { name: 'Vlad Banykin', email: 'v@example.com' },
      outSide: {
        id: 'out-1',
        amount: new Prisma.Decimal('12.50'),
        date: new Date('2026-12-25T10:00:00.000Z'),
        description: null,
        accountId: 'a1',
        account: { name: 'Card', currency: 'EUR' },
      },
      inSide: null,
    });
    expect(await findTransferByClientId(args)).toMatchObject({
      id: 'tr1',
      out: { transactionId: 'out-1', amount: 12.5 },
      in: null,
    });
    expect(db.transfer.findFirst.mock.calls[0][0].where).toEqual({
      householdId: 'h1',
      outSide: { userId: 'u1', clientId: 'c1' },
    });
  });

  it('is null when no transfer carries the id', async () => {
    db.transfer.findFirst.mockResolvedValue(null);
    expect(await findTransferByClientId(args)).toBeNull();
  });
});
