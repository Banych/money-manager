import {
  formatUnitPrice,
  receiptTotals,
  unitBase,
  unitPrice,
} from '@/lib/shopping/prices';
import { describe, expect, it } from 'vitest';

describe('unitPrice', () => {
  it('converts grams and millilitres to kg and litres', () => {
    expect(unitPrice(4.5, 500, 'G')).toEqual({ value: 9, per: 'kg' });
    expect(unitPrice(1.25, 250, 'ML')).toEqual({ value: 5, per: 'L' });
  });

  it('keeps kg, litres and pieces', () => {
    expect(unitPrice(189.9, 1, 'KG')).toEqual({ value: 189.9, per: 'kg' });
    expect(unitPrice(1.99, 1, 'L')).toEqual({ value: 1.99, per: 'L' });
    expect(unitPrice(3, 6, 'PCS')).toEqual({ value: 0.5, per: 'pcs' });
  });

  it('rounds to cents', () => {
    expect(unitPrice(94.98, 600, 'G')).toEqual({ value: 158.3, per: 'kg' });
    expect(unitPrice(1, 3, 'PCS')).toEqual({ value: 0.33, per: 'pcs' });
  });

  it('is null without a price, a quantity or a unit, or with no quantity', () => {
    expect(unitPrice(null, 1, 'KG')).toBeNull();
    expect(unitPrice(1, null, 'KG')).toBeNull();
    expect(unitPrice(1, 1, null)).toBeNull();
    expect(unitPrice(1, 0, 'KG')).toBeNull();
  });
});

describe('receiptTotals', () => {
  it('adds the priced lines and the difference to what was paid, in cents', () => {
    expect(receiptTotals(847.5, [189.9, 42.5, null, 0.1, 0.2])).toEqual({
      itemsTotal: 232.7,
      difference: 614.8,
      unpriced: 1,
    });
  });

  it('is zero difference when the lines add up', () => {
    expect(receiptTotals(0.3, [0.1, 0.2])).toEqual({
      itemsTotal: 0.3,
      difference: 0,
      unpriced: 0,
    });
  });
});

describe('unitBase', () => {
  it('maps each unit to what its price is per', () => {
    expect(unitBase('G')).toBe('kg');
    expect(unitBase('KG')).toBe('kg');
    expect(unitBase('ML')).toBe('L');
    expect(unitBase('L')).toBe('L');
    expect(unitBase('PCS')).toBe('pcs');
    expect(unitBase(null)).toBeNull();
  });
});

describe('formatUnitPrice', () => {
  it('shows the money and the base unit', () => {
    expect(formatUnitPrice({ value: 9, per: 'kg' }, 'EUR')).toBe('€9.00/kg');
    expect(formatUnitPrice({ value: 0.5, per: 'pcs' }, 'USD')).toBe(
      '$0.50/pcs'
    );
  });
});
