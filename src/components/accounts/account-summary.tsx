import { accountTypeLabels } from '@/constants/accounts';
import { accountTile, sparklinePoints } from '@/lib/accounts-view';
import { formatMoney } from '@/lib/format-money';
import type { AccountOverview } from '@/lib/queries/accounts';

const LINE_WIDTH = 320;
const LINE_HEIGHT = 64;

/** The account page's top card: tile, name, balance, 30-day line, last entry. */
export default function AccountSummary({
  account,
  lastEntry,
}: {
  account: AccountOverview;
  /** `lastEntryLabel()` in the phone's zone. */
  lastEntry: string;
}) {
  const tile = accountTile(account.id, account.name);
  return (
    <section className="bg-card text-card-foreground flex flex-col gap-3 rounded-2xl p-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold"
          style={{ background: tile.background, color: tile.foreground }}
        >
          {tile.letter}
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold break-words [font-stretch:75%]">
            {account.name}
          </h1>
          <p className="text-muted-foreground text-sm">
            {accountTypeLabels[account.type]} · {account.currency}
          </p>
        </div>
      </div>
      <p
        className={`text-5xl font-extrabold [font-stretch:75%] ${account.balance < 0 ? 'text-destructive' : ''}`}
      >
        {formatMoney(account.balance, account.currency)}
      </p>
      <svg
        aria-hidden
        viewBox={`0 0 ${LINE_WIDTH} ${LINE_HEIGHT}`}
        preserveAspectRatio="none"
        className="h-16 w-full"
      >
        <polyline
          points={sparklinePoints(account.line, LINE_WIDTH, LINE_HEIGHT)}
          fill="none"
          stroke={tile.background}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <p className="text-muted-foreground text-xs">30 days · {lastEntry}</p>
    </section>
  );
}
