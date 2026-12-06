import { formatMoney } from '@/lib/format-money';
import { currencyTileAmountClass } from '@/lib/home';
import type { CurrencyBalance } from '@/lib/transactions/totals';
import Link from 'next/link';

const tile =
  'bg-card text-card-foreground flex min-h-20 flex-col justify-center rounded-2xl px-4 py-3';

/** One balance per currency; each leads to the accounts list (the phone's only way there). */
export default function CurrencyTiles({
  balances,
}: {
  balances: CurrencyBalance[];
}) {
  if (balances.length === 0) {
    return (
      <Link
        href="/accounts/new"
        className={`${tile} font-semibold`}
      >
        Add an account
        <span className="text-muted-foreground text-sm font-normal">
          Balances per currency show here
        </span>
      </Link>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-3">
      {balances.map(({ currency, balance, count }) => {
        const amount = formatMoney(balance, currency);
        return (
          <li key={currency}>
            <Link
              href="/accounts"
              className={tile}
            >
              <span className="text-muted-foreground text-xs">
                {currency} · {count} {count === 1 ? 'account' : 'accounts'}
              </span>
              <span
                className={`${currencyTileAmountClass(amount)} font-extrabold whitespace-nowrap [font-stretch:75%]`}
              >
                {amount}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
