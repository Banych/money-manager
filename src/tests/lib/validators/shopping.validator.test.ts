import {
  addLineValidator,
  createListItemValidator,
  finishTripValidator,
  updateLineValidator,
  kindSearchValidator,
  tickListItemValidator,
} from '@/lib/validators/shopping.validator';
import { describe, expect, it } from 'vitest';

const messages = (input: unknown) => {
  const result = createListItemValidator.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe('createListItemValidator', () => {
  it('accepts a kind name alone, normalised', () => {
    expect(
      createListItemValidator.parse({ kindName: '  Chicken   wings ' })
    ).toEqual({
      kindName: 'Chicken wings',
    });
  });

  it('accepts a kind id with every optional field', () => {
    const input = {
      clientId: 'c-1',
      kindId: 'kind-1',
      productId: 'product-1',
      quantity: 1.5,
      unit: 'KG',
      note: 'the big pack',
    };
    expect(createListItemValidator.parse(input)).toEqual(input);
  });

  it('needs exactly one of kind id and kind name', () => {
    expect(messages({})).toContain('Give a kind id or a kind name');
    expect(messages({ kindId: 'k', kindName: 'Milk' })).toContain(
      'Give a kind id or a kind name'
    );
  });

  it('refuses a kind name that is empty or over 60 characters after normalising', () => {
    expect(messages({ kindName: '   ' })).toContain(
      'Kind name must be 1 to 60 characters'
    );
    expect(messages({ kindName: 'a'.repeat(61) })).toContain(
      'Kind name must be 1 to 60 characters'
    );
  });

  it('keeps quantity and unit together', () => {
    expect(messages({ kindName: 'Milk', quantity: 2 })).toContain(
      'Quantity and unit go together'
    );
    expect(messages({ kindName: 'Milk', unit: 'L' })).toContain(
      'Quantity and unit go together'
    );
  });

  it('refuses a quantity that is not positive or too large', () => {
    expect(
      messages({ kindName: 'Milk', quantity: 0, unit: 'L' }).length
    ).toBeGreaterThan(0);
    expect(
      messages({ kindName: 'Milk', quantity: 100001, unit: 'L' }).length
    ).toBeGreaterThan(0);
  });

  it('allows at most 3 decimals', () => {
    expect(messages({ kindName: 'Milk', quantity: 1.005, unit: 'KG' })).toEqual(
      []
    );
    expect(messages({ kindName: 'Milk', quantity: 0.125, unit: 'KG' })).toEqual(
      []
    );
    expect(
      messages({ kindName: 'Milk', quantity: 0.0001, unit: 'KG' })
    ).toContain('At most 3 decimals');
    for (const quantity of [16392.33, 16408.168, 16424.006, 99999.999]) {
      expect(messages({ kindName: 'Milk', quantity, unit: 'G' })).toEqual([]);
    }
    expect(
      messages({ kindName: 'Milk', quantity: 16392.3301, unit: 'G' })
    ).toContain('At most 3 decimals');
  });

  it('refuses an unknown unit', () => {
    expect(
      messages({ kindName: 'Milk', quantity: 1, unit: 'CUP' }).length
    ).toBeGreaterThan(0);
  });

  it('drops an empty note and refuses one over 200 characters', () => {
    expect(
      createListItemValidator.parse({ kindName: 'Milk', note: '' })
    ).toEqual({
      kindName: 'Milk',
    });
    expect(messages({ kindName: 'Milk', note: 'a'.repeat(201) })).toContain(
      'Note must be at most 200 characters'
    );
  });

  it('refuses a client id that is empty or over 64 characters', () => {
    expect(messages({ kindName: 'Milk', clientId: '' })).toContain(
      'Client id must be 1 to 64 characters'
    );
    expect(messages({ kindName: 'Milk', clientId: 'a'.repeat(65) })).toContain(
      'Client id must be 1 to 64 characters'
    );
  });

  it('takes a category only with a new kind name', () => {
    expect(messages({ kindName: 'Milk', categoryId: 'cat-1' })).toEqual([]);
    expect(messages({ kindId: 'kind-1', categoryId: 'cat-1' })).toContain(
      'A category goes with a new kind name'
    );
  });

  it('takes a brand and variant for a product not known yet, normalised', () => {
    expect(
      createListItemValidator.parse({
        kindName: 'Chicken wings',
        brand: '  Brand   X ',
        name: '',
      })
    ).toEqual({ kindName: 'Chicken wings', brand: 'Brand X', name: null });
  });

  it('refuses a brand or variant together with a product id', () => {
    expect(
      messages({ kindId: 'kind-1', productId: 'p-1', brand: 'X' })
    ).toContain('Pick a product or type a brand, not both');
    expect(messages({ kindName: 'Milk', brand: 'x'.repeat(61) })).toContain(
      'Brand must be at most 60 characters'
    );
  });
});

describe('tickListItemValidator', () => {
  it('takes a boolean', () => {
    expect(tickListItemValidator.parse({ checked: true })).toEqual({
      checked: true,
    });
    expect(tickListItemValidator.safeParse({ checked: 'yes' }).success).toBe(
      false
    );
  });
});

describe('kindSearchValidator', () => {
  it('normalises q and needs 1 to 60 characters', () => {
    expect(kindSearchValidator.parse({ q: '  chi  ' })).toEqual({ q: 'chi' });
    expect(kindSearchValidator.safeParse({ q: '  ' }).success).toBe(false);
    expect(kindSearchValidator.safeParse({}).success).toBe(false);
    expect(kindSearchValidator.safeParse({ q: 'a'.repeat(61) }).success).toBe(
      false
    );
  });
});

const issues = (
  schema: {
    safeParse: (v: unknown) => {
      success: boolean;
      error?: { issues: { message: string }[] };
    };
  },
  input: unknown
) => {
  const result = schema.safeParse(input);
  return result.success ? [] : result.error!.issues.map((i) => i.message);
};

describe('finishTripValidator', () => {
  const now = new Date().toISOString();

  it('takes a shop name and a payment to log', () => {
    expect(
      finishTripValidator.parse({
        shopName: '  Lidl ',
        payment: { mode: 'log', accountId: 'acc-1', amount: 847.5, date: now },
      })
    ).toEqual({
      shopName: 'Lidl',
      payment: { mode: 'log', accountId: 'acc-1', amount: 847.5, date: now },
    });
  });

  it('takes a shop id and an expense to attach', () => {
    expect(
      finishTripValidator.parse({
        shopId: 'shop-1',
        clientId: 'c-1',
        payment: { mode: 'attach', transactionId: 'tx-1' },
      })
    ).toEqual({
      shopId: 'shop-1',
      clientId: 'c-1',
      payment: { mode: 'attach', transactionId: 'tx-1' },
    });
  });

  it('needs exactly one of shop id and shop name', () => {
    const payment = { mode: 'attach', transactionId: 'tx-1' };
    expect(issues(finishTripValidator, { payment })).toContain(
      'Give a shop id or a shop name'
    );
    expect(
      issues(finishTripValidator, { shopId: 's', shopName: 'Lidl', payment })
    ).toContain('Give a shop id or a shop name');
  });

  it('applies the add-transaction rules to a logged payment', () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    expect(
      issues(finishTripValidator, {
        shopName: 'Lidl',
        payment: { mode: 'log', accountId: 'acc-1', amount: 0, date: now },
      })
    ).toContain('Amount must be greater than zero');
    expect(
      issues(finishTripValidator, {
        shopName: 'Lidl',
        payment: { mode: 'log', accountId: 'acc-1', amount: 5, date: future },
      })
    ).toContain('Date cannot be in the future');
  });

  it('refuses an unknown payment mode', () => {
    expect(
      finishTripValidator.safeParse({
        shopName: 'Lidl',
        payment: { mode: 'cash' },
      }).success
    ).toBe(false);
  });
});

describe('updateLineValidator', () => {
  it('takes a product, quantity, unit and price', () => {
    expect(
      updateLineValidator.parse({
        brand: ' Brand A ',
        name: '',
        tags: ['marinated'],
        quantity: 0.6,
        unit: 'KG',
        price: 94.98,
      })
    ).toEqual({
      brand: 'Brand A',
      name: null,
      tags: ['marinated'],
      quantity: 0.6,
      unit: 'KG',
      price: 94.98,
    });
  });

  it('clears a price or a quantity with null', () => {
    expect(updateLineValidator.parse({ price: null })).toEqual({ price: null });
    expect(updateLineValidator.parse({ quantity: null, unit: null })).toEqual({
      quantity: null,
      unit: null,
    });
  });

  it('keeps brand and name together, and quantity and unit together', () => {
    expect(issues(updateLineValidator, { brand: 'A' })).toContain(
      'Brand and name go together'
    );
    expect(issues(updateLineValidator, { quantity: 1 })).toContain(
      'Quantity and unit go together'
    );
    expect(issues(updateLineValidator, { quantity: 1, unit: null })).toContain(
      'Quantity and unit go together'
    );
  });

  it('refuses a negative or huge price and an empty change', () => {
    expect(issues(updateLineValidator, { price: -1 }).length).toBeGreaterThan(
      0
    );
    expect(
      issues(updateLineValidator, { price: 1000001 }).length
    ).toBeGreaterThan(0);
    expect(issues(updateLineValidator, {})).toContain('Nothing to change');
  });
});

describe('addLineValidator', () => {
  it('takes a kind by name or id, with optional product, quantity and price', () => {
    expect(
      addLineValidator.parse({
        kindName: ' Chocolate ',
        brand: 'C',
        name: null,
        price: 65,
      })
    ).toEqual({
      kindName: 'Chocolate',
      brand: 'C',
      name: null,
      price: 65,
    });
    expect(issues(addLineValidator, { price: 1 })).toContain(
      'Give a kind id or a kind name'
    );
  });

  it('takes a category only with a new kind name', () => {
    expect(
      addLineValidator.parse({ kindName: 'Batteries', categoryId: 'cat-9' })
    ).toEqual({ kindName: 'Batteries', categoryId: 'cat-9' });
    expect(
      issues(addLineValidator, { kindId: 'kind-1', categoryId: 'cat-9' })
    ).toContain('A category goes with a new kind name');
  });
});
