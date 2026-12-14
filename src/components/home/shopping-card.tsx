import Link from 'next/link';
import { shoppingCardText } from '@/lib/shopping/home-card';

/** The yellow card: what is left to get, and one line naming some of it. */
export default function ShoppingCard({
  count,
  inBaskets,
  line,
}: {
  count: number;
  inBaskets: number;
  line: string | null;
}) {
  const { title, detail } = shoppingCardText({ count, inBaskets, line });
  return (
    <Link
      href="/shopping"
      className="flex min-h-20 items-center justify-between gap-4 rounded-2xl bg-shopping px-4 py-3 text-shopping-foreground"
    >
      <span className="min-w-0">
        <span className="block font-bold">{title}</span>
        {detail && <span className="block truncate text-sm">{detail}</span>}
      </span>
      {count > 0 && (
        <span className="text-4xl font-extrabold [font-stretch:75%]">
          {count}
        </span>
      )}
    </Link>
  );
}
