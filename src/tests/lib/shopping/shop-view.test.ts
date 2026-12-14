import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { groupShoppingList } from '@/lib/shopping/list-view';
import {
  basketLabel,
  isShopMode,
  parseListView,
  shoppingProgress,
  shopSections,
} from '@/lib/shopping/shop-view';
import { describe, expect, it } from 'vitest';

const ME = 'user-me';
const HER = 'user-her';

const fruit = { id: 'cat-fruit', name: 'Fruit & veg', sortOrder: 0 };
const dairy = { id: 'cat-dairy', name: 'Dairy & eggs', sortOrder: 1 };

const item = (
  id: string,
  category: ShoppingListItemJson['kind']['category'],
  tickedBy: string | null = null,
  kindName = id
): ShoppingListItemJson => ({
  id,
  clientId: null,
  kind: { id: 'k-' + kindName, name: kindName, category },
  product: null,
  quantity: null,
  unit: null,
  note: null,
  recipe: null,
  addedBy: 'Vlad',
  addedById: 'u-vlad',
  checkedAt: tickedBy ? '2026-12-06T10:00:00.000Z' : null,
  checkedBy: tickedBy === HER ? 'Olena' : tickedBy === ME ? 'Vlad' : null,
  checkedById: tickedBy,
  createdAt: '2026-12-04T10:00:00.000Z',
});

const lines = (items: ShoppingListItemJson[]) =>
  groupShoppingList(items).flatMap((group) => group.lines);

describe('parseListView', () => {
  it('reads tiles, and anything else as rows', () => {
    expect(parseListView('tiles')).toBe('tiles');
    expect(parseListView('rows')).toBe('rows');
    expect(parseListView(null)).toBe('rows');
    expect(parseListView('TILES')).toBe('rows');
    expect(parseListView(undefined)).toBe('rows');
  });
});

describe('isShopMode', () => {
  it("is on with one of the user's own ticks", () => {
    expect(isShopMode(lines([item('beets', fruit, ME)]), ME)).toBe(true);
  });

  it("is off with only the partner's ticks, or none", () => {
    expect(isShopMode(lines([item('milk', dairy, HER)]), ME)).toBe(false);
    expect(isShopMode(lines([item('milk', dairy)]), ME)).toBe(false);
    expect(isShopMode([], ME)).toBe(false);
  });
});

describe('shoppingProgress', () => {
  it('counts lines ticked by either partner out of all lines', () => {
    const progress = shoppingProgress(
      lines([
        item('beets', fruit, ME),
        item('apples', fruit, ME),
        item('dill', fruit),
        item('milk', dairy, HER),
        item('cream', dairy),
      ]),
      ME
    );
    expect(progress).toEqual({
      done: 3,
      total: 5,
      mine: 2,
      partner: 1,
      partnerName: 'Olena',
    });
  });

  it('counts a kind both open and ticked as two lines, as the list shows it', () => {
    const progress = shoppingProgress(
      lines([item('m1', dairy, HER, 'Milk'), item('m2', dairy, null, 'Milk')]),
      ME
    );
    expect(progress).toMatchObject({ done: 1, total: 2, partner: 1 });
  });

  it('has no partner name without a partner tick', () => {
    expect(
      shoppingProgress(lines([item('beets', fruit, ME)]), ME).partnerName
    ).toBeNull();
  });
});

describe('shopSections', () => {
  it('keeps what is left by aisle and moves ticks into baskets', () => {
    const groups = groupShoppingList([
      item('beets', fruit, ME),
      item('dill', fruit),
      item('milk', dairy, HER),
      item('cream', dairy, ME),
    ]);
    const sections = shopSections(groups, ME);
    expect(
      sections.aisles.map((g) => [g.label, g.lines.map((l) => l.kind.name)])
    ).toEqual([['Fruit & veg', ['dill']]]);
    expect(sections.mine.map((l) => l.kind.name)).toEqual(['beets', 'cream']);
    expect(sections.partner.map((l) => l.kind.name)).toEqual(['milk']);
  });

  it('leaves out an aisle whose every line is ticked', () => {
    const groups = groupShoppingList([item('milk', dairy, ME)]);
    expect(shopSections(groups, ME).aisles).toEqual([]);
  });
});

describe('basketLabel', () => {
  it("names the partner's basket, or says Partner's", () => {
    expect(basketLabel('Olena')).toBe("Olena's basket");
    expect(basketLabel(null)).toBe("Partner's basket");
  });
});
