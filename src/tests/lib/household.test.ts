import { PrismaClient } from '@/generated/prisma';
import { resolveHouseholdId } from '@/lib/household';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function createFakePrisma() {
  const fake = {
    user: { findUnique: vi.fn(), update: vi.fn() },
    household: { findMany: vi.fn() },
  };
  return { fake, prisma: fake as unknown as PrismaClient };
}

const original = process.env.ALLOWED_EMAILS;
let fake: ReturnType<typeof createFakePrisma>['fake'];
let prisma: PrismaClient;

beforeEach(() => {
  process.env.ALLOWED_EMAILS = 'vlad@example.com,partner@example.com';
  ({ fake, prisma } = createFakePrisma());
});

afterEach(() => {
  if (original === undefined) {
    delete process.env.ALLOWED_EMAILS;
  } else {
    process.env.ALLOWED_EMAILS = original;
  }
  vi.restoreAllMocks();
});

describe('resolveHouseholdId', () => {
  it("returns the row's household without writing", async () => {
    fake.user.findUnique.mockResolvedValue({
      householdId: 'h1',
      email: 'vlad@example.com',
    });

    expect(await resolveHouseholdId(prisma, 'u1')).toBe('h1');
    expect(fake.household.findMany).not.toHaveBeenCalled();
    expect(fake.user.update).not.toHaveBeenCalled();
  });

  it('joins an allowed row without a household to the only one', async () => {
    fake.user.findUnique.mockResolvedValue({
      householdId: null,
      email: 'Partner@Example.com',
    });
    fake.household.findMany.mockResolvedValue([{ id: 'h1' }]);

    expect(await resolveHouseholdId(prisma, 'u2')).toBe('h1');
    expect(fake.user.update).toHaveBeenCalledWith({
      where: { id: 'u2' },
      data: { householdId: 'h1' },
    });
  });

  it('leaves an unlisted row without a household unchanged', async () => {
    fake.user.findUnique.mockResolvedValue({
      householdId: null,
      email: 'stranger@example.com',
    });

    expect(await resolveHouseholdId(prisma, 'u3')).toBeNull();
    expect(fake.household.findMany).not.toHaveBeenCalled();
    expect(fake.user.update).not.toHaveBeenCalled();
  });

  it('returns null when the user row is gone', async () => {
    fake.user.findUnique.mockResolvedValue(null);

    expect(await resolveHouseholdId(prisma, 'u4')).toBeNull();
    expect(fake.user.update).not.toHaveBeenCalled();
  });

  it.each([[[]], [[{ id: 'h1' }, { id: 'h2' }]]])(
    'refuses to guess with %j households, and logs it',
    async (households) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      fake.user.findUnique.mockResolvedValue({
        householdId: null,
        email: 'vlad@example.com',
      });
      fake.household.findMany.mockResolvedValue(households);

      expect(await resolveHouseholdId(prisma, 'u1')).toBeNull();
      expect(fake.user.update).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledOnce();
    }
  );
});
