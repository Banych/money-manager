import {
  shoppingCardText,
  summarizeShoppingCard,
  type ShoppingCardRow,
} from '@/lib/shopping/home-card';
import { describe, expect, it } from 'vitest';

const row = (
  kindName: string,
  o: Partial<ShoppingCardRow> = {}
): ShoppingCardRow => ({
  kindName,
  checked: false,
  createdAt: new Date('2026-12-05T10:00:00Z'),
  recipe: null,
  ...o,
});
const borscht = { id: 'r1', name: 'Borscht' };
const curry = { id: 'r2', name: 'Curry' };

describe('summarizeShoppingCard', () => {
  it("names the newest recipe's missing items", () => {
    expect(
      summarizeShoppingCard([
        row('Rice', {
          recipe: curry,
          createdAt: new Date('2026-12-04T10:00:00Z'),
        }),
        row('Beets', { recipe: borscht }),
        row('dill', { recipe: borscht }),
        row('Milk'),
      ])
    ).toEqual({
      count: 4,
      inBaskets: 0,
      line: 'Borscht needs Beets and dill',
    });
  });

  it('picks the recipe by when its item was added, not by list order', () => {
    expect(
      summarizeShoppingCard([
        row('Beets', {
          recipe: borscht,
          createdAt: new Date('2026-12-01T10:00:00Z'),
        }),
        row('Rice', {
          recipe: curry,
          createdAt: new Date('2026-12-03T10:00:00Z'),
        }),
      ]).line
    ).toBe('Curry needs Rice');
  });

  it('counts each kind once and skips ticked rows', () => {
    expect(
      summarizeShoppingCard([
        row('Milk'),
        row(' milk '),
        row('Bread', { checked: true }),
      ])
    ).toEqual({ count: 1, inBaskets: 1, line: 'Milk' });
  });

  it('shortens a long line', () => {
    expect(
      summarizeShoppingCard([row('A'), row('B'), row('C'), row('D')]).line
    ).toBe('A, B and 2 more');
  });

  it('ignores a recipe whose rows are all ticked', () => {
    expect(
      summarizeShoppingCard([
        row('Beets', { recipe: borscht, checked: true }),
        row('Milk'),
        row('Eggs'),
      ])
    ).toEqual({ count: 2, inBaskets: 1, line: 'Milk and Eggs' });
  });

  it('says nothing for an empty list', () => {
    expect(summarizeShoppingCard([])).toEqual({
      count: 0,
      inBaskets: 0,
      line: null,
    });
    expect(summarizeShoppingCard([row('Milk', { checked: true })])).toEqual({
      count: 0,
      inBaskets: 1,
      line: null,
    });
  });

  it('counts what is in baskets once per kind', () => {
    expect(
      summarizeShoppingCard([
        row('Milk', { checked: true }),
        row('milk', { checked: true }),
        row('Bread', { checked: true }),
        row('Eggs'),
      ]).inBaskets
    ).toBe(2);
  });
});

describe('shoppingCardText', () => {
  it('says the count is what is still to buy, with the baskets beside it', () => {
    expect(shoppingCardText({ count: 23, inBaskets: 4, line: 'Milk' })).toEqual(
      {
        title: 'Still to buy · 4 in baskets',
        detail: 'Milk',
      }
    );
    expect(shoppingCardText({ count: 2, inBaskets: 0, line: null })).toEqual({
      title: 'Still to buy',
      detail: null,
    });
  });

  it('does not call a list empty while things are in baskets', () => {
    expect(shoppingCardText({ count: 0, inBaskets: 3, line: null })).toEqual({
      title: 'Everything is in a basket',
      detail: '3 in baskets',
    });
    expect(shoppingCardText({ count: 0, inBaskets: 0, line: null }).title).toBe(
      'The shopping list is empty'
    );
  });
});
