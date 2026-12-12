import type { ReceiptLineJson } from '@/lib/queries/shopping-trips';
import {
  confirmOnce,
  lineRemovedMessage,
  removeLineQuestion,
  lineChanges,
  lineDraft,
  planReceiptExit,
} from '@/lib/shopping/receipt-form';
import { describe, expect, it, vi } from 'vitest';

const line: ReceiptLineJson = {
  id: 'l1',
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

describe('planReceiptExit', () => {
  const totals = { itemsTotal: 10, difference: 0, unpriced: 0 };

  it('saves every changed line before leaving', () => {
    expect(
      planReceiptExit(
        new Map<string, ReturnType<typeof lineChanges>>([
          ['a', { price: 2 }],
          ['b', null],
          ['c', { quantity: 1, unit: 'KG' }],
        ]),
        totals
      )
    ).toEqual({
      save: [
        ['a', { price: 2 }],
        ['c', { quantity: 1, unit: 'KG' }],
      ],
      blocked: 0,
      confirmDifference: false,
    });
  });

  it('blocks leaving while a line cannot be read', () => {
    expect(
      planReceiptExit(new Map([['a', 'invalid' as const]]), totals).blocked
    ).toBe(1);
  });

  it('asks about a difference only once every line has a price', () => {
    expect(
      planReceiptExit(new Map(), { itemsTotal: 8, difference: 2, unpriced: 0 })
        .confirmDifference
    ).toBe(true);
    expect(
      planReceiptExit(new Map(), { itemsTotal: 8, difference: 2, unpriced: 1 })
        .confirmDifference
    ).toBe(false);
    expect(planReceiptExit(new Map(), null).confirmDifference).toBe(false);
  });

  it('does not ask about the difference while lines still need saving', () => {
    expect(
      planReceiptExit(new Map([['a', { price: 2 }]]), {
        itemsTotal: 8,
        difference: 2,
        unpriced: 0,
      }).confirmDifference
    ).toBe(false);
  });
});

describe('removing a receipt line', () => {
  it('asks first, naming the kind', () => {
    expect(removeLineQuestion('Milk')).toEqual({
      title: 'Remove Milk from the receipt?',
      description:
        'Its price is dropped, and anything from your list in it goes back on the list.',
    });
  });

  it('says what happened, true for a line with no list rows too', () => {
    expect(lineRemovedMessage('Milk')).toEqual({
      message: 'Removed Milk from the receipt.',
      description: 'Anything from your list in it is back on the list.',
    });
  });
});

describe('confirmOnce', () => {
  it('lets the first confirm through and drops the rest', () => {
    const remove = vi.fn();
    const confirm = confirmOnce();
    // Two taps on Remove while the question closes (issue 214).
    confirm.run(remove);
    confirm.run(remove);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(confirm.done()).toBe(true);
  });

  it('lets one more through after a reset', () => {
    const remove = vi.fn();
    const confirm = confirmOnce();
    confirm.run(remove);
    confirm.reset();
    expect(confirm.done()).toBe(false);
    confirm.run(remove);
    confirm.run(remove);
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
