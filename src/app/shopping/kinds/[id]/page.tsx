import type { Metadata } from 'next';
import KindCategoryPicker from '@/components/shopping/kind-category-picker';
import { getAuthSession } from '@/lib/auth';
import { formatShort } from '@/lib/date';
import { getProductCategories } from '@/lib/queries/shopping';
import { getKindComparison } from '@/lib/queries/shopping-prices';
import { filterByTag } from '@/lib/shopping/compare';
import { firstParam } from '@/lib/shopping/search-params';
import { kindAisle } from '@/lib/shopping/list-view';
import { formatUnitPrice } from '@/lib/shopping/prices';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Prices - Money Manager',
};

const productLabel = (p: { brand: string | null; name: string | null }) =>
  [p.brand, p.name].filter(Boolean).join(' · ') || 'No brand';

/**
 * One kind's prices (spec flow 5): every product's latest unit price per
 * shop, cheapest first, one block per currency and unit; tags filter it.
 * Below them, the kind's category and every product, priced or not.
 */
export default async function KindPricesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tag?: string | string[] }>;
}) {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const tag = firstParam(query.tag);
  const [comparison, categories] = await Promise.all([
    getKindComparison(session.user.householdId, id),
    getProductCategories(session.user.householdId),
  ]);
  if (!comparison) notFound();
  const groups = filterByTag(comparison.groups, tag);
  const aisle = kindAisle(comparison.kind.categoryId, categories);
  const chip = (active: boolean) =>
    cn(
      'inline-flex min-h-11 items-center rounded-full border px-3 text-sm',
      active
        ? 'border-foreground bg-foreground text-background'
        : 'bg-card text-foreground'
    );

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href="/shopping/prices"
        className="text-sm text-muted-foreground"
      >
        ← Prices
      </Link>
      <PageHeading className="mt-2">{comparison.kind.name}</PageHeading>
      <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
        <span
          aria-hidden
          className="h-2.5 w-2.5 shrink-0 rounded-sm"
          style={{ background: aisle.color }}
        />
        {aisle.label}
      </p>

      {comparison.tags.length > 0 && (
        <nav
          aria-label="Filter by tag"
          className="mb-4 flex flex-wrap gap-2"
        >
          <Link
            href={`/shopping/kinds/${id}`}
            className={chip(tag === '')}
          >
            All
          </Link>
          {comparison.tags.map((t) => (
            <Link
              key={t}
              href={`/shopping/kinds/${id}?tag=${encodeURIComponent(t)}`}
              className={chip(t.toLowerCase() === tag.toLowerCase())}
            >
              {t}
            </Link>
          ))}
        </nav>
      )}

      {groups.length === 0 ? (
        <p className="text-muted-foreground">
          No prices {tag ? 'with this tag ' : ''}yet.
        </p>
      ) : (
        groups.map((group) => (
          <section
            key={`${group.currency}-${group.per}`}
            className="mb-6"
          >
            <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
              {group.currency} · per {group.per}
            </h2>
            <ol className="divide-y rounded-lg border bg-card">
              {group.rows.map((row, index) => (
                <li key={`${row.productId}-${row.shopName}`}>
                  <Link
                    href={`/shopping/products/${row.productId}`}
                    className="flex min-h-14 items-center gap-3 px-3 py-2"
                  >
                    <span className="w-6 text-sm text-muted-foreground">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">
                        {productLabel(row)}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {row.shopName} · {formatShort(row.date)}
                        {row.tags.length > 0 && ` · ${row.tags.join(', ')}`}
                      </span>
                    </span>
                    <span className="font-medium text-foreground">
                      {formatUnitPrice(row.unitPrice, row.currency)}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}

      <section
        aria-labelledby="kind-products"
        className="mb-6"
      >
        <h2
          id="kind-products"
          className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase"
        >
          Products
        </h2>
        {comparison.products.length === 0 ? (
          <p className="text-muted-foreground">None yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {comparison.products.map((product) => (
              <li key={product.id}>
                <Link
                  href={`/shopping/products/${product.id}`}
                  className="flex min-h-11 flex-col justify-center px-3 py-2"
                >
                  <span className="font-medium text-foreground">
                    {productLabel(product)}
                  </span>
                  {product.tags.length > 0 && (
                    <span className="text-sm text-muted-foreground">
                      {product.tags.join(', ')}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="kind-category">
        <h2
          id="kind-category"
          className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase"
        >
          Category on the list
        </h2>
        <KindCategoryPicker
          kindId={comparison.kind.id}
          categoryId={comparison.kind.categoryId}
          categories={categories}
        />
      </section>
    </div>
  );
}
