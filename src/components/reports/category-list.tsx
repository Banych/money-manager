import { TransactionType } from '@/generated/prisma';
import { formatMoney } from '@/lib/format-money';
import type { CategoryRow } from '@/lib/report';
import { reportListHref } from '@/lib/report-link';
import { cn } from '@/lib/utils';
import Link from 'next/link';

type CategoryListProps = {
  title: string;
  /** "Against November by today". */
  caption: string;
  rows: CategoryRow[];
  currency: string;
  from: Date;
  to: Date;
};

/**
 * Expense categories ranked, each with its share of the largest and its
 * change against last time; a named one opens the matching Spending list,
 * whose sum equals it.
 */
export default function CategoryList({
  title,
  caption,
  rows,
  currency,
  from,
  to,
}: CategoryListProps) {
  return (
    <section aria-labelledby="report-categories">
      <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
        <h2
          id="report-categories"
          className="text-sm font-bold"
        >
          {title}
        </h2>
        <p className="text-muted-foreground text-xs">{caption}</p>
      </div>
      <ul className="bg-card divide-y rounded-2xl border">
        {rows.map((row) => {
          const body = (
            <>
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: row.color }}
                />
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate font-semibold',
                    !row.category && 'text-muted-foreground'
                  )}
                >
                  {row.label}
                </span>
                <span className="font-semibold">
                  {formatMoney(row.total, currency)}
                </span>
              </span>
              <span className="mt-1.5 flex items-center gap-3">
                <span
                  aria-hidden
                  className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full"
                >
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${row.share}%`,
                      backgroundColor: row.color,
                    }}
                  />
                </span>
                <span
                  className={cn(
                    'w-12 shrink-0 text-right text-xs font-medium',
                    row.change.label === 'new'
                      ? 'text-muted-foreground'
                      : row.change.rise
                        ? 'text-rise'
                        : 'text-income'
                  )}
                >
                  {row.change.label}
                </span>
              </span>
            </>
          );
          return (
            <li key={row.key}>
              {row.category ? (
                <Link
                  href={reportListHref({
                    from,
                    to,
                    type: TransactionType.EXPENSE,
                    category: row.category,
                    currency,
                  })}
                  className="focus-visible:outline-ring block px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2"
                >
                  {body}
                </Link>
              ) : (
                <div className="px-4 py-3">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
