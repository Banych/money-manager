import {
  currencySymbol,
  formatMoney,
  formatSignedMoney,
} from '@/lib/format-money';
import { describe, expect, it } from 'vitest';

describe('formatMoney', () => {
  it('shows the symbol, thousands separators and cents', () => {
    expect(formatMoney(1234.5, 'EUR')).toBe('€1,234.50');
    expect(formatMoney(0, 'USD')).toBe('$0.00');
    expect(formatMoney(12, 'JPY')).toBe('¥12.00');
  });

  it('puts a true minus (U+2212) before the symbol', () => {
    expect(formatMoney(-3, 'GBP')).toBe('−£3.00');
    expect(formatMoney(-1234.5, 'EUR')).not.toContain('-');
  });

  it('rounds to cents and drops the minus on a zero', () => {
    expect(formatMoney(10.005, 'EUR')).toBe('€10.01');
    expect(formatMoney(-0.004, 'EUR')).toBe('€0.00');
  });

  it('falls back to the currency code', () => {
    expect(formatMoney(5, 'CHF')).toBe('CHF 5.00');
  });
});

describe('formatSignedMoney', () => {
  it('signs money in with a plus and money out with a true minus', () => {
    expect(formatSignedMoney(2400, 'EUR', 'in')).toBe('+€2,400.00');
    expect(formatSignedMoney(61.2, 'EUR', 'out')).toBe('−€61.20');
    expect(formatSignedMoney(120, 'UAH', 'out')).toBe('−UAH 120.00');
  });

  it('signs the magnitude, whatever sign the number carries', () => {
    expect(formatSignedMoney(-5, 'EUR', 'out')).toBe('−€5.00');
    expect(formatSignedMoney(-5, 'EUR', 'in')).toBe('+€5.00');
  });

  it('shows no sign on an amount that rounds to zero', () => {
    expect(formatSignedMoney(0, 'EUR', 'out')).toBe('€0.00');
    expect(formatSignedMoney(0.004, 'EUR', 'in')).toBe('€0.00');
  });
});

describe('currencySymbol', () => {
  it("gives the currency's sign, or its code when it has none", () => {
    expect(currencySymbol('EUR')).toBe('€');
    expect(currencySymbol('XYZ')).toBe('XYZ');
  });
});
