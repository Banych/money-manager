import type { Metadata } from 'next';
import AisleHeading from '@/components/shopping/aisle-heading';
import ShoppingTabs from '@/components/shopping/shopping-tabs';
import { getAuthSession } from '@/lib/auth';
import { aisleColor } from '@/lib/colors';
import { getShoppingList } from '@/lib/queries/shopping';
import { getPriceIndex } from '@/lib/queries/shopping-prices';
import { getPendingTrips } from '@/lib/queries/shopping-trips';
import { formatUnitPrice } from '@/lib/shopping/prices';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Prices - Money Manager',
};

/**
 * Every kind of the household by category, with where it is cheapest now
 * (spec flow 5); a kind not priced yet is listed too, so any kind's page,
 * its category and its products can be reached from here.
 */
export default async function PricesPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const { householdId } = session.user;
  const [categories, items, trips] = await Promise.all([
    getPriceIndex(householdId),
    getShoppingList(householdId),
    getPendingTrips(householdId),
  ]);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <PageHeading className="mb-3">Prices</PageHeading>
      <ShoppingTabs
        current="prices"
        seed={{
          items,
          trips,
          user: { id: session.user.id, name: session.user.name ?? null },
        }}
      />
      {categories.length === 0 ? (
        <p className="text-muted-foreground">
          Nothing here yet: items added to the list show here, and prices come
          from the receipts of finished trips.
        </p>
      ) : (
        categories.map((category) => (
          <section
            key={category.id ?? 'none'}
            aria-labelledby={`prices-${category.id ?? 'none'}`}
            className="mb-6"
          >
            <AisleHeading
              id={`prices-${category.id ?? 'none'}`}
              label={category.name}
              color={aisleColor(category.name)}
              count={category.kinds.length}
            />
            <ul className="divide-y rounded-2xl border bg-card">
              {category.kinds.map((kind) => (
                <li key={kind.id}>
                  <Link
                    href={`/shopping/kinds/${kind.id}`}
                    className="flex min-h-14 flex-col justify-center px-3 py-2"
                  >
                    <span className="font-medium text-foreground">
                      {kind.name}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {kind.best.length === 0
                        ? 'No prices yet'
                        : kind.best
                            .map(
                              (best) =>
                                `${formatUnitPrice(best, best.currency)} at ${best.shopName}`
                            )
                            .join(' · ')}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
