import { formatMoney } from '@/lib/format-money';
import { accountTile, sparklinePoints } from '@/lib/accounts-view';
import { cn } from '@/lib/utils';
import Link from 'next/link';

const LINE_WIDTH = 52;
const LINE_HEIGHT = 24;

/**
 * One account: its letter tile, name and balance, then the last entry and
 * bank check beside the 30-day balance line.
 */
export default function AccountRow({
  id,
  name,
  currency,
  balance,
  line,
  lastEntry,
  check,
}: {
  id: string;
  name: string;
  currency: string;
  balance: number;
  line: number[];
  lastEntry: string;
  /** `checkStatus()` in the phone's zone. */
  check: { label: string; flagged: boolean };
}) {
  const tile = accountTile(id, name);
  return (
    <Link
      href={`/accounts/${id}`}
      className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-xl px-2 py-2 hover:bg-muted/60"
    >
      <span
        aria-hidden
        className="row-span-2 flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold"
        style={{ background: tile.background, color: tile.foreground }}
      >
        {tile.letter}
      </span>
      <span className="line-clamp-2 font-semibold break-words">{name}</span>
      <span
        className={`text-right font-bold whitespace-nowrap ${balance < 0 ? 'text-destructive' : ''}`}
      >
        {formatMoney(balance, currency)}
      </span>
      {/* Under the name, so the name has the row's width less the balance;
          the status wraps as a whole rather than breaking, and the 30-day
          line sits at the end of this row. */}
      <span className="col-span-2 col-start-2 flex items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-wrap gap-x-1 text-xs text-muted-foreground">
          <span className="whitespace-nowrap">{lastEntry} ·</span>
          <span
            className={cn(
              'max-w-full shrink-0 truncate',
              check.flagged && 'font-semibold text-rise'
            )}
          >
            {check.label}
          </span>
        </span>
        <svg
          aria-hidden
          className="shrink-0"
          width={LINE_WIDTH}
          height={LINE_HEIGHT}
          viewBox={`0 0 ${LINE_WIDTH} ${LINE_HEIGHT}`}
        >
          <polyline
            points={sparklinePoints(line, LINE_WIDTH, LINE_HEIGHT)}
            fill="none"
            stroke={tile.background}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      </span>
    </Link>
  );
}
