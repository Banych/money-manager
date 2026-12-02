import { currencySymbols } from '@/constants/accounts';

const SYMBOLS: Record<string, string> = currencySymbols;

const NUMBER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * The one money formatter: the currency's symbol, thousands separators and
 * always two decimals ("€1,234.50", "-$3.00"; JPY too, since amounts are
 * stored to the cent). Takes a number: server code converts a Decimal with
 * moneyToNumber() first.
 */
export function formatMoney(amount: number, currency: string): string {
  const symbol = SYMBOLS[currency] ?? `${currency} `;
  const formatted = NUMBER.format(Math.abs(amount));
  // -0.004 rounds to "0.00": no minus sign on a zero.
  const negative = amount < 0 && formatted !== '0.00';
  return `${negative ? '-' : ''}${symbol}${formatted}`;
}
