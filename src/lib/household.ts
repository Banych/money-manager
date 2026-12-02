import { Prisma, PrismaClient } from '@/generated/prisma';
import { isAllowedEmail } from '@/lib/allowlist';

/**
 * The household of a signed-in user, joining it on the way when needed.
 *
 * - The user's row has a householdId: that one.
 * - It has none and ALLOWED_EMAILS lists its email: the row joins the
 *   household (a first sign-in, or a row the old code created before the
 *   household existed).
 * - It has none and the email is not listed, or there is no row: null, and
 *   nothing changes, so an old cookie of an unlisted account never joins.
 *
 * The household is the only row of `Household`. With none or several this
 * cannot tell which one the person belongs to, so it logs and returns null
 * (the session then counts as signed out).
 */
export async function resolveHouseholdId(
  prisma: PrismaClient | Prisma.TransactionClient,
  userId: string
): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { householdId: true, email: true },
  });
  if (!user) return null;
  if (user.householdId) return user.householdId;
  if (!isAllowedEmail(user.email)) return null;

  const households = await prisma.household.findMany({
    select: { id: true },
    take: 2,
  });
  if (households.length !== 1) {
    // eslint-disable-next-line no-console
    console.error(
      `Cannot join a household: expected exactly one, found ${households.length}`
    );
    return null;
  }

  const householdId = households[0].id;
  await prisma.user.update({
    where: { id: userId },
    data: { householdId },
  });
  return householdId;
}
