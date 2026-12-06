import { MINUS } from '@/lib/format-money';

/**
 * A percentage change with its sign: "+12.3%", "−4.0%" (a true minus,
 * as the Report writes), and no sign on a value that rounds to zero, so
 * nothing ever reads "+-100%".
 */
export function signedPercent(value: number, fractionDigits = 1): string {
  const magnitude = Math.abs(value).toFixed(fractionDigits);
  if (Number(magnitude) === 0) return `${magnitude}%`;
  return `${value > 0 ? '+' : MINUS}${magnitude}%`;
}
