import type { BarSegment } from '@/lib/home';
import { formatMoney } from '@/lib/format-money';
import { cn } from '@/lib/utils';
import { PendingLink } from '@/components/pending-link';
import Link from 'next/link';

type HomeHeroProps = {
  /** "December". */
  monthLabel: string;
  /** null: no account and no spending, nothing to show a total in. */
  currency: string | null;
  spent: number;
  /** Currencies with spending; chips show when there are two or more. */
  currencies: string[];
  segments: BarSegment[];
  comparison: { left: string; right: string | null };
};

/** Home's cobalt block: this month's spending, by category, against last month. */
export default function HomeHero({
  monthLabel,
  currency,
  spent,
  currencies,
  segments,
  comparison,
}: HomeHeroProps) {
  return (
    <section
      aria-label={`Spent in ${monthLabel}`}
      className="rounded-3xl bg-primary px-5 pt-5 pb-4 text-primary-foreground md:px-8 md:pt-7"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium">Spent in {monthLabel}</p>
        {currencies.length > 1 && (
          <nav
            aria-label="Currency"
            className="-mt-2 -mr-2 flex flex-wrap justify-end"
          >
            {currencies.map((code) => (
              <PendingLink
                key={code}
                href={`/dashboard?currency=${code}`}
                aria-current={code === currency ? 'true' : undefined}
                className={cn(
                  'flex min-h-11 min-w-11 items-center justify-center px-1'
                )}
              >
                <span
                  className={cn(
                    'rounded-full border border-current px-2.5 py-0.5 text-xs font-semibold',
                    code === currency && 'bg-primary-foreground text-primary'
                  )}
                >
                  {code}
                </span>
              </PendingLink>
            ))}
          </nav>
        )}
      </div>

      {currency ? (
        <p className="mt-1 text-5xl leading-tight font-extrabold [font-stretch:75%]">
          {formatMoney(spent, currency)}
        </p>
      ) : (
        <p className="mt-2 text-lg font-semibold">
          <Link
            href="/accounts/new"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Add an account to start
          </Link>
        </p>
      )}

      {currency &&
        (segments.length > 0 ? (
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
            <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {segments.map((segment) => (
                <li
                  key={segment.key}
                  className="flex items-center gap-1.5"
                >
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: segment.color }}
                  />
                  {segment.label}
                  <span className="sr-only"> {segment.percent}%</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-3 text-sm">
            Nothing spent yet this month. Tap + to log an expense.
          </p>
        ))}

      {currency && (
        <p className="mt-4 flex justify-between gap-3 border-t border-primary-foreground/25 pt-3 text-sm">
          <span>{comparison.left}</span>
          {comparison.right && (
            <span className="font-semibold">{comparison.right}</span>
          )}
        </p>
      )}
    </section>
  );
}
