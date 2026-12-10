import { describe, expect, it } from 'vitest';

import {
  currencyOptions,
  isCurrencyLocked,
  refusesCurrencyChange,
} from '@/lib/account-currency';
import { formatMoney } from '@/lib/format-money';

describe('currencyOptions', () => {
  it('offers EUR, USD, PLN, UAH, RUB, GBP and JPY', () =>
    expect(currencyOptions().map((o) => o.code)).toEqual([
      'EUR',
      'USD',
      'PLN',
      'UAH',
      'RUB',
      'GBP',
      'JPY',
    ]));

  it('labels PLN, UAH and RUB with their signs', () =>
    expect(
      currencyOptions()
        .filter((o) => ['PLN', 'UAH', 'RUB'].includes(o.code))
        .map((o) => o.label)
    ).toEqual(['PLN (zł)', 'UAH (₴)', 'RUB (₽)']));

  it('keeps a listed account currency once', () =>
    expect(currencyOptions('UAH').filter((o) => o.code === 'UAH')).toHaveLength(
      1
    ));

  it('puts an unlisted account currency first', () =>
    expect(currencyOptions('CHF')[0]).toEqual({ code: 'CHF', label: 'CHF' }));
});

describe('the currency rule', () => {
  it('locks the currency once there is an entry', () => {
    expect(isCurrencyLocked(true)).toBe(true);
    expect(isCurrencyLocked(false)).toBe(false);
  });

  it('refuses only a different currency on an account with entries', () => {
    expect(refusesCurrencyChange('EUR', 'USD', true)).toBe(true);
    expect(refusesCurrencyChange('EUR', 'EUR', true)).toBe(false);
    expect(refusesCurrencyChange('EUR', undefined, true)).toBe(false);
    expect(refusesCurrencyChange('EUR', 'USD', false)).toBe(false);
  });

  it('leaves the shown symbols alone', () => {
    expect(formatMoney(5210.01, 'PLN')).toBe('PLN 5,210.01');
    expect(formatMoney(19014.7, 'UAH')).toBe('UAH 19,014.70');
    expect(formatMoney(23654.12, 'RUB')).toBe('RUB 23,654.12');
  });
});
