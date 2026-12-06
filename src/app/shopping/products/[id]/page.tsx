import ProductTagsEditor from '@/components/shopping/product-tags-editor';
import { getAuthSession } from '@/lib/auth';
import { formatShort } from '@/lib/date';
import { formatMoney } from '@/lib/format-money';
import { getProductHistory } from '@/lib/queries/shopping-prices';
import { formatQuantity } from '@/lib/shopping/list-view';
import { formatUnitPrice } from '@/lib/shopping/prices';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

const productLabel = (p: { brand: string | null; name: string | null }) =>
  [p.brand, p.name].filter(Boolean).join(' · ') || 'No brand';

/** One product's price history (spec flow 5), each row to its trip. */
export default async function ProductPricesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const { id } = await params;
  const history = await getProductHistory(session.user.householdId, id);
  if (!history) notFound();
  const { product, rows } = history;

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href={`/shopping/kinds/${product.kind.id}`}
        className="text-muted-foreground text-sm"
      >
        ← {product.kind.name}
      </Link>
      <PageHeading className="mt-2">{productLabel(product)}</PageHeading>
      <p className="text-muted-foreground mb-4 text-sm">{product.kind.name}</p>

      <ProductTagsEditor
        productId={product.id}
        tags={product.tags}
      />

      {rows.length === 0 ? (
        <p className="text-muted-foreground mt-4">No prices yet.</p>
      ) : (
        <ul className="bg-card mt-4 divide-y rounded-lg border">
          {rows.map((row) => (
            <li key={row.lineId}>
              <Link
                href={`/shopping/trips/${row.tripId}`}
                className="flex min-h-14 items-center gap-3 px-3 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block font-medium">
                    {row.shopName}
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {formatShort(row.date)}
                    {formatQuantity(row.quantity, row.unit) &&
                      ` · ${formatQuantity(row.quantity, row.unit)}`}
                    {!row.currency && ' · payment deleted'}
                  </span>
                </span>
                <span className="text-right">
                  <span className="text-foreground block font-medium">
                    {row.currency
                      ? formatMoney(row.price, row.currency)
                      : row.price.toFixed(2)}
                  </span>
                  {row.unitPrice && row.currency && (
                    <span className="text-muted-foreground text-sm">
                      {formatUnitPrice(row.unitPrice, row.currency)}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
