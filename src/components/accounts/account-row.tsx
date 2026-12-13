import { formatMoney } from '@/lib/format-money';
import { accountTile, sparklinePoints } from '@/lib/accounts-view';
import { cn } from '@/lib/utils';
import Link from 'next/link';

const LINE_WIDTH = 52;
const LINE_HEIGHT = 24;

/**
 * One account: its letter tile, last entry and bank check, 30-day balance
 * line and balance.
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
      className="flex min-h-16 items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted/60"
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold"
        style={{ background: tile.background, color: tile.foreground }}
      >
        {tile.letter}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2 font-semibold break-words">{name}</span>
        <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
          <span className="min-w-0 shrink-[3] truncate">{lastEntry} ·</span>
          <span
            className={cn(
              'min-w-0 truncate',
              check.flagged && 'font-semibold text-rise'
            )}
          >
            {check.label}
          </span>
        </span>
      </span>
      <svg
        aria-hidden
        width={LINE_WIDTH}
        height={LINE_HEIGHT}
        viewBox={`0 0 ${LINE_WIDTH} ${LINE_HEIGHT}`}
        className="shrink-0"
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
      <span
        className={`shrink-0 text-right font-bold whitespace-nowrap ${balance < 0 ? 'text-destructive' : ''}`}
      >
        {formatMoney(balance, currency)}
      </span>
    </Link>
  );
}
