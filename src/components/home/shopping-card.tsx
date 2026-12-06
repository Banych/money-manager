import Link from 'next/link';

/** The yellow card: what is left to get, and one line naming some of it. */
export default function ShoppingCard({
  count,
  line,
}: {
  count: number;
  line: string | null;
}) {
  return (
    <Link
      href="/shopping"
      className="bg-shopping text-shopping-foreground flex min-h-20 items-center justify-between gap-4 rounded-2xl px-4 py-3"
    >
      {count > 0 ? (
        <>
          <span className="min-w-0">
            <span className="block font-bold">On the shopping list</span>
            {line && <span className="block truncate text-sm">{line}</span>}
          </span>
          <span className="text-4xl font-extrabold [font-stretch:75%]">
            {count}
          </span>
        </>
      ) : (
        <span>
          <span className="block font-bold">The shopping list is empty</span>
          <span className="block text-sm">
            Add what you need on the Shopping tab
          </span>
        </span>
      )}
    </Link>
  );
}
