import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import {
  canUntick,
  clearSubmitted,
  formatQuantity,
  groupShoppingList,
  listCategoryOf,
  parseQuantityInput,
  previewCategory,
  UNIT_OPTIONS,
} from '@/lib/shopping/list-view';
import { describe, expect, it } from 'vitest';

const item = (
  id: string,
  category: ShoppingListItemJson['kind']['category'],
  overrides: Partial<ShoppingListItemJson> = {}
): ShoppingListItemJson => ({
  id,
  clientId: null,
  kind: { id: 'k-' + id, name: id, category },
  product: null,
  quantity: null,
  unit: null,
  note: null,
  recipe: null,
  addedBy: 'Vlad',
  checkedAt: null,
  checkedBy: null,
  checkedById: null,
  createdAt: '2026-12-04T10:00:00.000Z',
  ...overrides,
});

const meat = { id: 'cat-meat', name: 'Meat & fish', sortOrder: 1 };
const dairy = { id: 'cat-dairy', name: 'Dairy & eggs', sortOrder: 2 };

describe('groupShoppingList', () => {
  it('groups in the order the API sends, with uncategorised items last', () => {
    const groups = groupShoppingList([
      item('wings', meat),
      item('fish', meat),
      item('milk', dairy),
      item('foil', null),
    ]);

    expect(
      groups.map((g) => [g.key, g.label, g.items.map((i) => i.id)])
    ).toEqual([
      ['cat-meat', 'Meat & fish', ['wings', 'fish']],
      ['cat-dairy', 'Dairy & eggs', ['milk']],
      ['none', 'Other items', ['foil']],
    ]);
  });

  it('puts "Other items" last even when the API sends one earlier', () => {
    const groups = groupShoppingList([item('foil', null), item('milk', dairy)]);

    expect(groups.map((g) => g.key)).toEqual(['cat-dairy', 'none']);
  });

  it('orders sections by category order, so an item added offline joins its place', () => {
    // A queued add is appended after the server's items.
    const groups = groupShoppingList([
      item('milk', dairy),
      item('foil', null),
      item('wings', meat),
    ]);

    expect(groups.map((g) => g.key)).toEqual(['cat-meat', 'cat-dairy', 'none']);
  });

  it('answers no groups for an empty list', () => {
    expect(groupShoppingList([])).toEqual([]);
  });
});

describe('listCategoryOf', () => {
  it('answers the category of a same-named kind on the list, any case', () => {
    const items = [item('Milk', dairy), item('Foil', null)];

    expect(listCategoryOf(' milk ', items)).toEqual(dairy);
    expect(listCategoryOf('Foil', items)).toBeNull();
    expect(listCategoryOf('Bread', items)).toBeNull();
  });
});

describe('previewCategory', () => {
  const categories = [meat, dairy];
  const list = [item('Milk', dairy)];

  it("uses a known kind's own category first", () => {
    expect(
      previewCategory({
        kindCategoryId: 'cat-meat',
        name: 'Milk',
        items: list,
        categories,
      })
    ).toEqual(meat);
    expect(
      previewCategory({
        kindCategoryId: null,
        name: 'Milk',
        items: list,
        categories,
      })
    ).toBeNull();
  });

  it('uses the category picked for a new kind, then a same-named kind on the list', () => {
    expect(
      previewCategory({
        chosenCategoryId: 'cat-meat',
        name: 'Milk',
        items: list,
        categories,
      })
    ).toEqual(meat);
    expect(
      previewCategory({ name: ' milk ', items: list, categories })
    ).toEqual(dairy);
    expect(
      previewCategory({ name: 'Bread', items: list, categories })
    ).toBeNull();
  });
});

describe('parseQuantityInput', () => {
  it('reads a decimal comma as a point and ignores spaces', () => {
    expect(parseQuantityInput('1,5')).toBe(1.5);
    expect(parseQuantityInput(' 2 ')).toBe(2);
    expect(parseQuantityInput('0.125')).toBe(0.125);
    expect(parseQuantityInput('.5')).toBe(0.5);
  });

  it('is undefined while empty', () => {
    expect(parseQuantityInput('')).toBeUndefined();
    expect(parseQuantityInput('  ')).toBeUndefined();
  });

  it('is NaN for zero, more than 3 decimals, or not a number', () => {
    expect(parseQuantityInput('0')).toBeNaN();
    expect(parseQuantityInput('1.2345')).toBeNaN();
    expect(parseQuantityInput('abc')).toBeNaN();
    expect(parseQuantityInput('-1')).toBeNaN();
    expect(parseQuantityInput('1,5,0')).toBeNaN();
  });

  it('is NaN above 100,000, the server limit', () => {
    expect(parseQuantityInput('100000')).toBe(100000);
    expect(parseQuantityInput('150000')).toBeNaN();
  });
});

describe('formatQuantity', () => {
  it('shows the amount with its unit, without trailing zeros', () => {
    expect(formatQuantity(1.5, 'KG')).toBe('1.5 kg');
    expect(formatQuantity(500, 'G')).toBe('500 g');
    expect(formatQuantity(2, 'L')).toBe('2 L');
    expect(formatQuantity(250, 'ML')).toBe('250 ml');
    expect(formatQuantity(3, 'PCS')).toBe('3 pcs');
    expect(formatQuantity(0.125, 'KG')).toBe('0.125 kg');
  });

  it('is null without a quantity', () => {
    expect(formatQuantity(null, null)).toBeNull();
  });
});

describe('UNIT_OPTIONS', () => {
  it('offers every unit once', () => {
    expect(UNIT_OPTIONS.map((o) => o.value).sort()).toEqual([
      'G',
      'KG',
      'L',
      'ML',
      'PCS',
    ]);
  });
});

describe('clearSubmitted', () => {
  const sent = { name: 'milk', quantityText: '2', note: 'big' };

  it('clears every field that still holds what was sent', () => {
    expect(clearSubmitted(sent, sent)).toEqual({
      name: '',
      quantityText: '',
      note: '',
    });
  });

  it('keeps what was typed after sending', () => {
    expect(
      clearSubmitted({ name: 'bre', quantityText: '2', note: 'big' }, sent)
    ).toEqual({ name: 'bre', quantityText: '', note: '' });
  });
});

describe('canUntick', () => {
  it('is true only for your own tick', () => {
    const mine = item('a', null, { checkedAt: 'x', checkedById: 'user-1' });
    const theirs = item('b', null, { checkedAt: 'x', checkedById: 'user-2' });

    expect(canUntick(mine, 'user-1')).toBe(true);
    expect(canUntick(theirs, 'user-1')).toBe(false);
    expect(canUntick(item('c', null), 'user-1')).toBe(false);
  });
});
