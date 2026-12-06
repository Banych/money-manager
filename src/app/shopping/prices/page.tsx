import { getAuthSession } from '@/lib/auth';
import { getPriceIndex } from '@/lib/queries/shopping-prices';
import { formatUnitPrice } from '@/lib/shopping/prices';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

/**
 * Every kind of the household by category, with where it is cheapest now
 * (spec flow 5); a kind not priced yet is listed too, so any kind's page,
 * its category and its products can be reached from here.
 */
export default async function PricesPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const categories = await getPriceIndex(session.user.householdId);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href="/shopping"
        className="text-muted-foreground text-sm"
      >
        ← Shopping list
      </Link>
      <PageHeading className="mt-2 mb-4">Prices</PageHeading>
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
            <h2
              id={`prices-${category.id ?? 'none'}`}
              className="text-muted-foreground mb-2 text-sm font-semibold tracking-wide uppercase"
            >
              {category.name}
            </h2>
            <ul className="bg-card divide-y rounded-lg border">
              {category.kinds.map((kind) => (
                <li key={kind.id}>
                  <Link
                    href={`/shopping/kinds/${kind.id}`}
                    className="flex min-h-14 flex-col justify-center px-3 py-2"
                  >
                    <span className="text-foreground font-medium">
                      {kind.name}
                    </span>
                    <span className="text-muted-foreground text-sm">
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
