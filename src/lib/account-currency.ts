import { supportedCurrencies } from '@/constants/accounts';

export type CurrencyOption = { code: string; label: string };

/**
 * The currencies an account form offers. An account whose currency is not on
 * the list (an imported one) gets its own code first, so the select never
 * shows a blank value and a rename keeps the currency.
 */
export function currencyOptions(current?: string): CurrencyOption[] {
  const options: CurrencyOption[] = supportedCurrencies.map(
    ({ code, label }) => ({ code, label })
  );
  if (current && !options.some((o) => o.code === current)) {
    return [{ code: current, label: current }, ...options];
  }
  return options;
}

/**
 * Once an account has an entry its currency is fixed: a change would relabel
 * every past amount (1,000 UAH reading as €1,000) and break the rule that an
 * entry only moves between accounts of one currency.
 */
export function isCurrencyLocked(hasEntries: boolean): boolean {
  return hasEntries;
}

/** The server's side of that rule: the same currency is always accepted. */
export function refusesCurrencyChange(
  stored: string,
  requested: string | undefined,
  hasEntries: boolean
): boolean {
  return requested !== undefined && requested !== stored && hasEntries;
}
