import type { ReceiptLineJson } from '@/lib/queries/shopping-trips';
import { lineChanges, lineDraft } from '@/lib/shopping/receipt-form';
import { describe, expect, it } from 'vitest';

const line: ReceiptLineJson = {
  id: 'l1',
  listItemId: 'i1',
  kind: { id: 'k1', name: 'Chicken wings' },
  product: { id: 'p1', brand: 'Brand A', name: null, tags: [] },
  quantity: 1.5,
  unit: 'KG',
  price: 189.9,
  unitPrice: { value: 126.6, per: 'kg' },
  lastElsewhere: null,
};

describe('lineDraft', () => {
  it('starts from the saved line, prices with two decimals', () => {
    expect(lineDraft(line)).toEqual({
      brand: 'Brand A',
      name: '',
      quantityText: '1.5',
      unit: 'KG',
      priceText: '189.90',
    });
  });

  it('starts empty where the line has nothing, with pieces as the unit', () => {
    expect(
      lineDraft({
        ...line,
        product: { ...line.product, brand: null },
        quantity: null,
        unit: null,
        price: null,
      })
    ).toEqual({
      brand: '',
      name: '',
      quantityText: '',
      unit: 'PCS',
      priceText: '',
    });
  });
});

describe('lineChanges', () => {
  it('is null when nothing changed', () => {
    expect(lineChanges(line, lineDraft(line))).toBeNull();
  });

  it('sends the price alone when only the price changed, comma accepted', () => {
    expect(
      lineChanges(line, { ...lineDraft(line), priceText: '175,5' })
    ).toEqual({ price: 175.5 });
  });

  it('sends brand and name together, and quantity and unit together', () => {
    expect(lineChanges(line, { ...lineDraft(line), brand: 'Brand B' })).toEqual(
      { brand: 'Brand B', name: null }
    );
    expect(
      lineChanges(line, { ...lineDraft(line), unit: 'G', quantityText: '600' })
    ).toEqual({ quantity: 600, unit: 'G' });
  });

  it('clears a price or a quantity left empty', () => {
    expect(
      lineChanges(line, { ...lineDraft(line), priceText: '', quantityText: '' })
    ).toEqual({
      price: null,
      quantity: null,
      unit: null,
    });
  });

  it('is invalid for a price or quantity that is not a number', () => {
    expect(lineChanges(line, { ...lineDraft(line), priceText: 'abc' })).toBe(
      'invalid'
    );
    expect(
      lineChanges(line, { ...lineDraft(line), quantityText: '1.2345' })
    ).toBe('invalid');
  });

  it('ignores case and spacing in the brand when deciding whether it changed', () => {
    expect(
      lineChanges(line, { ...lineDraft(line), brand: ' Brand A ' })
    ).toBeNull();
  });
});
