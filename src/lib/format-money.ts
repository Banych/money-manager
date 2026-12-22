import { currencySymbols } from '@/constants/accounts';

const SYMBOLS: Record<string, string> = currencySymbols;

const NUMBER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** The minus sign on money: U+2212 MINUS SIGN, never a hyphen. */
export const MINUS = '−';

/** The sign shown before an amount: "€", or the code itself ("UAH"). */
export function currencySymbol(currency: string): string {
  return SYMBOLS[currency] ?? currency;
}

const magnitude = (amount: number, currency: string) =>
  `${SYMBOLS[currency] ?? `${currency} `}${NUMBER.format(Math.abs(amount))}`;

// -0.004 rounds to "0.00": no sign on a zero.
const roundsToZero = (amount: number) =>
  NUMBER.format(Math.abs(amount)) === '0.00';

/**
 * The one money formatter: the currency's symbol, thousands separators and
 * always two decimals ("€1,234.50", "−$3.00" with a true minus; JPY too,
 * since amounts are stored to the cent). Takes a number: server code
 * converts a Decimal with moneyToNumber() first.
 */
export function formatMoney(amount: number, currency: string): string {
  const negative = amount < 0 && !roundsToZero(amount);
  return `${negative ? MINUS : ''}${magnitude(amount, currency)}`;
}

/**
 * An amount signed by its direction, not by the number's sign: "+€2,400.00"
 * for money in, "−€61.20" for money out, unsigned when it rounds to zero.
 * Use it wherever a sign would otherwise be glued before formatMoney().
 */
export function formatSignedMoney(
  amount: number,
  currency: string,
  direction: 'in' | 'out'
): string {
  if (roundsToZero(amount)) return magnitude(amount, currency);
  return `${direction === 'in' ? '+' : MINUS}${magnitude(amount, currency)}`;
}
