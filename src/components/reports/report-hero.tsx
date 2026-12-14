import type { BarSegment } from '@/lib/home';
import { formatMoney } from '@/lib/format-money';
import { reportHref } from '@/lib/report';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PendingLink } from '@/components/pending-link';

type ReportHeroProps = {
  monthKey: string;
  /** "December 2026". */
  label: string;
  /** null at the edge of the months the report accepts. */
  previous: { key: string; label: string } | null;
  next: { key: string; label: string } | null;
  /** null: the household has no entries in any of the six months. */
  currency: string | null;
  /** Whether `currency` has entries this month. */
  hasEntries: boolean;
  spent: number;
  segments: BarSegment[];
  footer: { income: string; left: string | null } | null;
};

/** The report's cobalt block: the month with arrows, what went out, by category. */
export default function ReportHero({
  label,
  previous,
  next,
  currency,
  hasEntries,
  spent,
  segments,
  footer,
}: ReportHeroProps) {
  const arrow =
    'focus-visible:outline-primary-foreground flex min-h-11 items-center gap-0.5 text-sm font-medium focus-visible:outline-2';
  return (
    <section
      aria-label={`Spent in ${label}`}
      className="rounded-3xl bg-primary px-5 pt-2 pb-4 text-primary-foreground md:px-8"
    >
      <div className="flex items-center justify-between gap-2">
        {previous ? (
          <PendingLink
            href={reportHref(previous.key, currency)}
            aria-label={`Previous month, ${previous.label}`}
            className={arrow}
          >
            <ChevronLeft className="h-4 w-4" />
            {previous.label}
          </PendingLink>
        ) : (
          <span className="w-11" />
        )}
        <h1 className="text-sm font-bold">{label}</h1>
        {next ? (
          <PendingLink
            href={reportHref(next.key, currency)}
            aria-label={`Next month, ${next.label}`}
            className={arrow}
          >
            {next.label}
            <ChevronRight className="h-4 w-4" />
          </PendingLink>
        ) : (
          <span className="w-11" />
        )}
      </div>

      {currency && hasEntries ? (
        <p className="mt-1 text-5xl leading-tight font-extrabold [font-stretch:75%]">
          {formatMoney(spent, currency)}
        </p>
      ) : (
        <p className="mt-2 text-lg font-semibold">
          {currency
            ? `No ${currency} entries this month.`
            : 'No entries this month.'}
        </p>
      )}

      {segments.length > 0 && (
        <>
          <div
            aria-hidden
            className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full"
          >
            {segments.map((segment) => (
              <span
                key={segment.key}
                className="h-full"
                style={{
                  width: `${segment.percent}%`,
                  backgroundColor: segment.color,
                }}
              />
            ))}
          </div>
        </>
      )}

      {footer && (
        <p className="mt-3 flex justify-between gap-3 text-sm">
          <span>{footer.income}</span>
          {footer.left && <span className="font-semibold">{footer.left}</span>}
        </p>
      )}
    </section>
  );
}
