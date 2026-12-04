import {
  createListItemValidator,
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
