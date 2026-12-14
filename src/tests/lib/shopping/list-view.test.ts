import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import {
  canUntick,
  clearSubmitted,
  formatQuantity,
  formatTotal,
  groupShoppingList,
  kindAisle,
  lineEntries,
  lineMeta,
  listCategoryOf,
  parseQuantityInput,
  previewCategory,
  UNIT_OPTIONS,
} from '@/lib/shopping/list-view';
import { aisleColor } from '@/lib/colors';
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
  addedById: 'u-vlad',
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
      groups.map((g) => [
        g.key,
        g.label,
        g.lines.flatMap((line) => line.items.map((i) => i.id)),
      ])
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

const veg = { id: 'cat-veg', name: 'Vegetables', sortOrder: 0 };
const onionKind = { id: 'k-onion', name: 'Onions', category: veg };
const onion = (
  id: string,
  overrides: Partial<ShoppingListItemJson> = {}
): ShoppingListItemJson => item(id, veg, { kind: onionKind, ...overrides });
const curry = { id: 'r-curry', name: 'Curry' };
const dal = { id: 'r-dal', name: 'Dal' };
const linesOf = (items: ShoppingListItemJson[]) =>
  groupShoppingList(items).flatMap((group) => group.lines);

describe('groupShoppingList, merged lines', () => {
  it('makes one line of the unticked rows of one kind, with total and dish', () => {
    const [line, ...rest] = linesOf([
      onion('a', { quantity: 0.5, unit: 'KG', recipe: curry }),
      onion('b', { quantity: 400, unit: 'G' }),
    ]);

    expect(rest).toEqual([]);
    expect(line).toMatchObject({
      key: 'onions:open',
      kind: onionKind,
      checked: false,
      checkedById: null,
      total: '900 g',
      dishes: 'Curry',
      brand: null,
    });
    expect(line.items.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('keeps a ticked row apart from the unticked ones of its kind', () => {
    const lines = linesOf([
      onion('a', {
        checkedAt: '2026-12-04T11:00:00.000Z',
        checkedById: 'me',
        checkedBy: 'Vlad',
      }),
      onion('b'),
    ]);

    expect(lines.map((line) => [line.key, line.checked])).toEqual([
      ['onions:me', true],
      ['onions:open', false],
    ]);
    expect(lines[0]).toMatchObject({ checkedById: 'me', checkedBy: 'Vlad' });
  });

  it("keeps each partner's ticks on a line of their own", () => {
    const ticked = (id: string, by: string) =>
      onion(id, { checkedAt: '2026-12-04T11:00:00.000Z', checkedById: by });

    expect(
      linesOf([ticked('a', 'me'), ticked('b', 'partner')]).map((l) => l.key)
    ).toEqual(['onions:me', 'onions:partner']);
  });

  it('puts a row waiting to be sent on its kind’s open line', () => {
    const lines = linesOf([
      onion('a'),
      onion('local:c1', {
        clientId: 'c1',
        kind: { id: 'local:c1', name: 'onions', category: veg },
      }),
    ]);

    expect(lines).toHaveLength(1);
    expect(lines[0].kind).toEqual(onionKind);
    expect(lines[0].items.map((i) => i.id)).toEqual(['a', 'local:c1']);
  });

  it('orders the lines of a section by their first row', () => {
    const carrot = (id: string) =>
      item(id, veg, {
        kind: { id: 'k-carrot', name: 'Carrots', category: veg },
      });

    expect(
      linesOf([onion('a'), carrot('b'), onion('c')]).map((l) => l.key)
    ).toEqual(['onions:open', 'carrots:open']);
  });

  it('shows mixed dimensions side by side, and no total without quantities', () => {
    expect(
      linesOf([
        onion('a', { quantity: 1, unit: 'KG' }),
        onion('b', { quantity: 2, unit: 'PCS' }),
      ])[0].total
    ).toBe('1 kg + 2 pcs');
    expect(linesOf([onion('a'), onion('b')])[0].total).toBeNull();
  });

  it('names up to two dishes that fit, else counts them', () => {
    const dishes = (...recipes: (typeof curry | null)[]) =>
      linesOf(recipes.map((recipe, i) => onion(String(i), { recipe })))[0]
        .dishes;

    expect(dishes(curry, dal)).toBe('Curry, Dal');
    expect(dishes(curry, dal, { id: 'r3', name: 'Soup' })).toBe('3 dishes');
    expect(
      dishes(
        { id: 'r4', name: 'Slow-cooked beef cheeks' },
        { id: 'r5', name: 'Mushroom risotto' }
      )
    ).toBe('2 dishes');
    expect(dishes(curry, curry)).toBe('Curry');
    expect(dishes(null, null)).toBeNull();
  });

  it('shows the one brand named, or how many', () => {
    const milka = { id: 'p1', brand: 'Milka', name: null };
    const brand = (...products: (typeof milka | null)[]) =>
      linesOf(products.map((product, i) => onion(String(i), { product })))[0]
        .brand;

    expect(brand(milka, null)).toBe('Milka');
    expect(brand(milka, { id: 'p2', brand: 'Ritter', name: null })).toBe(
      '2 brands'
    );
    expect(brand(null)).toBeNull();
  });
});

describe('formatTotal', () => {
  it('joins the sums of each dimension', () => {
    expect(
      formatTotal([
        { quantity: 1, unit: 'L' },
        { quantity: 3, unit: 'PCS' },
      ])
    ).toBe('1 L + 3 pcs');
    expect(formatTotal([])).toBeNull();
  });
});

describe('lineMeta', () => {
  it('names who added a row only when it is the partner', () => {
    const [mine] = linesOf([onion('a', { addedBy: 'Vlad', addedById: 'me' })]);
    const [theirs] = linesOf([
      onion('a', { addedBy: 'Anna', addedById: 'partner' }),
    ]);
    expect(lineMeta(mine, 'me')).toBeNull();
    expect(lineMeta(theirs, 'me')).toBe('added by Anna');
  });

  it('counts the times a kind was added', () => {
    const [line] = linesOf([onion('a'), onion('b')]);
    expect(lineMeta(line, 'me')).toBe('added 2 times');
  });

  it('says a queued add waits to send', () => {
    const [line] = linesOf([
      onion('local:c1', { clientId: 'c1', addedBy: null, addedById: 'me' }),
    ]);
    expect(lineMeta(line, 'me')).toBe('waiting to send');
  });

  it('shows nothing on a ticked line, whose chip names who ticked it', () => {
    const [line] = linesOf([
      onion('a', { checkedAt: 'x', checkedById: 'me', checkedBy: 'Vlad' }),
    ]);
    expect(lineMeta(line, 'me')).toBeNull();
  });
});

describe('lineEntries', () => {
  it('names the source of each row: its dish, who added it, or waiting', () => {
    const [line] = linesOf([
      onion('a', { quantity: 0.5, unit: 'KG', recipe: curry }),
      onion('b', {
        addedBy: 'Vlad',
        product: { id: 'p1', brand: 'Milka', name: null },
        note: 'red ones',
      }),
      onion('local:c1', { clientId: 'c1', addedBy: null }),
    ]);

    expect(lineEntries(line)).toEqual([
      { id: 'a', source: 'Curry', amount: '0.5 kg', product: null, note: null },
      {
        id: 'b',
        source: 'Added by Vlad',
        amount: null,
        product: 'Milka',
        note: 'red ones',
      },
      {
        id: 'local:c1',
        source: 'Waiting to send',
        amount: null,
        product: null,
        note: null,
      },
    ]);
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

describe('kindAisle', () => {
  it("answers the category's name and its aisle colour", () => {
    expect(kindAisle('c1', [{ id: 'c1', name: 'Dairy' }])).toEqual({
      label: 'Dairy',
      color: aisleColor('Dairy'),
    });
  });

  it('falls back to Other items for no category or an unknown id', () => {
    const other = { label: 'Other items', color: aisleColor('Other items') };
    expect(kindAisle(null, [])).toEqual(other);
    expect(kindAisle('gone', [{ id: 'c1', name: 'Dairy' }])).toEqual(other);
  });
});
