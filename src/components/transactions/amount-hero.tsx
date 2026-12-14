import { currencySymbol } from '@/lib/format-money';

/**
 * The "+" form's amount as its hero (UI finishing pass): large and condensed,
 * no box, a line under it that turns to the focus colour. Shared by the
 * expense and income form and the transfer form behind the same toggle.
 */
export const AMOUNT_HERO_INPUT =
  'h-16 rounded-none border-0 border-b-2 bg-transparent px-0 text-5xl font-extrabold shadow-none [font-stretch:75%] placeholder:text-muted-foreground/50 focus-visible:border-ring focus-visible:ring-0 focus-visible:ring-offset-0 md:text-5xl dark:bg-transparent';

/** The amount label's currency for screen readers; the sign itself is hidden. */
export function AmountCurrencyName({ currency }: { currency?: string }) {
  if (!currency) return null;
  return <span className="sr-only"> in {currency}</span>;
}

/** The account's currency sign before the amount, once an account is picked. */
export function AmountSymbol({ currency }: { currency?: string }) {
  if (!currency) return null;
  return (
    <span
      aria-hidden
      className="text-3xl font-extrabold text-muted-foreground [font-stretch:75%]"
    >
      {currencySymbol(currency)}
    </span>
  );
}
