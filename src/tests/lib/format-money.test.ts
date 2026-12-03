import { formatMoney } from '@/lib/format-money';
import { describe, expect, it } from 'vitest';

describe('formatMoney', () => {
  it('shows the symbol, thousands separators and cents', () => {
    expect(formatMoney(1234.5, 'EUR')).toBe('€1,234.50');
    expect(formatMoney(0, 'USD')).toBe('$0.00');
    expect(formatMoney(12, 'JPY')).toBe('¥12.00');
  });

  it('puts the minus before the symbol', () => {
    expect(formatMoney(-3, 'GBP')).toBe('-£3.00');
  });

  it('rounds to cents and drops the minus on a zero', () => {
    expect(formatMoney(10.005, 'EUR')).toBe('€10.01');
    expect(formatMoney(-0.004, 'EUR')).toBe('€0.00');
  });

  it('falls back to the currency code', () => {
    expect(formatMoney(5, 'CHF')).toBe('CHF 5.00');
  });
});
