import { getAuthSession } from '@/lib/auth';
import { getPriceKinds } from '@/lib/queries/shopping-prices';
import { formatUnitPrice } from '@/lib/shopping/prices';
import Link from 'next/link';
import { redirect } from 'next/navigation';

/** Every kind with prices, with where it is cheapest now (spec flow 5). */
export default async function PricesPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const kinds = await getPriceKinds(session.user.householdId);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href="/shopping"
        className="text-sm text-gray-500"
      >
        ← Shopping list
      </Link>
      <h1 className="mt-2 mb-4 text-2xl font-bold text-gray-900">Prices</h1>
      {kinds.length === 0 ? (
        <p className="text-gray-600">
          No prices yet: they come from the receipts of finished trips.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-white">
          {kinds.map((kind) => (
            <li key={kind.id}>
              <Link
                href={`/shopping/kinds/${kind.id}`}
                className="flex min-h-14 flex-col justify-center px-3 py-2"
              >
                <span className="font-medium text-gray-900">{kind.name}</span>
                <span className="text-sm text-gray-500">
                  {kind.best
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
      )}
    </div>
  );
}
