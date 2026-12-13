import { reportHref, trendColumnLabel, type TrendColumn } from '@/lib/report';
import { isReportMonth } from '@/lib/month';
import { cn } from '@/lib/utils';
import { PendingLink } from '@/components/pending-link';

/**
 * Six months of expenses in one currency, stacked by category colour; a tap
 * on a month opens its report.
 */
export default function TrendChart({
  columns,
  currency,
}: {
  columns: TrendColumn[];
  currency: string;
}) {
  return (
    <section
      aria-labelledby="report-trend"
      className="rounded-2xl border bg-card px-3 pt-3 pb-2"
    >
      <h2
        id="report-trend"
        className="text-sm font-bold"
      >
        Six months
      </h2>
      <p className="text-xs text-muted-foreground">
        Expenses by category. Tap a month.
      </p>
      <ol className="mt-3 grid grid-cols-6 gap-1">
        {columns.map((column) => {
          const label = trendColumnLabel(column, currency);
          const body = (
            <>
              <span
                className={cn(
                  'flex h-28 w-full flex-col justify-end rounded-lg p-0.5',
                  column.selected && 'ring-2 ring-primary'
                )}
              >
                <span
                  className="flex w-full flex-col-reverse overflow-hidden rounded-md"
                  style={{ height: `${column.height}%` }}
                >
                  {column.segments.map((segment) => (
                    <span
                      key={segment.key}
                      className="w-full"
                      style={{
                        height: `${segment.percent}%`,
                        backgroundColor: segment.color,
                      }}
                    />
                  ))}
                </span>
              </span>
              <span
                className={cn(
                  'text-xs',
                  column.selected
                    ? 'font-bold text-foreground'
                    : 'text-muted-foreground'
                )}
              >
                {column.label}
              </span>
            </>
          );
          return (
            <li key={column.key}>
              {isReportMonth(column.key) ? (
                <PendingLink
                  href={reportHref(column.key, currency)}
                  aria-label={label}
                  aria-current={column.selected ? 'page' : undefined}
                  className="flex flex-col items-center gap-1 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {body}
                </PendingLink>
              ) : (
                // Before the first month the report opens: shown, not linked.
                <div
                  role="img"
                  aria-label={label}
                  className="flex flex-col items-center gap-1"
                >
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
