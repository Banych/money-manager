import type { RecipeJson } from '@/lib/queries/recipes';
import {
  addedMessage,
  addToListBody,
  addToListDraft,
  editRow,
  scaleQuantity,
  setServings,
  showsUnit,
  toggleRow,
  type AddToListDraft,
} from '@/lib/recipes/add-to-list-form';
import { addRecipeToListValidator } from '@/lib/validators/recipe.validator';
import { describe, expect, it } from 'vitest';

const ingredient = (
  kindId: string,
  kindName: string,
  quantity: number | null,
  unit: 'KG' | 'PCS' | null
) => ({
  id: 'i-' + kindId,
  kindId,
  kindName,
  categoryId: null,
  quantity,
  unit,
  note: null,
  position: 0,
});

const recipe: RecipeJson = {
  id: 'r1',
  name: 'Chicken curry',
  servings: 2,
  method: null,
  createdById: 'u',
  ingredients: [
    ingredient('k1', 'Chicken wings', 0.5, 'KG'),
    ingredient('k2', 'Onions', 2, 'PCS'),
    ingredient('k3', 'Oil', null, null),
  ],
};

const draft = (): AddToListDraft => {
  let n = 0;
  return addToListDraft(recipe, () => 'c' + ++n);
};
const texts = (value: AddToListDraft) =>
  value.rows.map((row) => row.quantityText);

describe('addToListDraft', () => {
  it("starts with every ingredient ticked at the recipe's amounts", () => {
    const value = draft();
    expect(value.servingsText).toBe('2');
    expect(value.recipeServings).toBe(2);
    expect(value.rows[0]).toEqual({
      clientId: 'c1',
      kindId: 'k1',
      kindName: 'Chicken wings',
      ticked: true,
      recipeQuantity: 0.5,
      quantityText: '0.5',
      unit: 'KG',
      edited: false,
    });
    expect(value.rows[2]).toMatchObject({
      clientId: 'c3',
      recipeQuantity: null,
      quantityText: '',
      unit: 'PCS',
    });
  });
});

describe('scaleQuantity', () => {
  it('scales and rounds to 3 decimals, never to 0', () => {
    expect(scaleQuantity(0.5, 2, 4)).toBe(1);
    expect(scaleQuantity(1, 3, 1)).toBe(0.333);
    expect(scaleQuantity(0.001, 50, 1)).toBe(0.001);
  });
});

describe('setServings', () => {
  it('scales the rows not edited by hand', () => {
    const edited = editRow(draft(), 1, { quantityText: '5' });
    const value = setServings(edited, '4');
    expect(value.servingsText).toBe('4');
    expect(texts(value)).toEqual(['1', '5', '']);
  });

  it('keeps every amount for servings that are not 1 to 50', () => {
    const doubled = setServings(draft(), '4');
    for (const text of ['', '0', '51', '2.5']) {
      const value = setServings(doubled, text);
      expect(value.servingsText).toBe(text);
      expect(texts(value)).toEqual(['1', '4', '']);
    }
  });

  it("goes back to the recipe's amounts", () => {
    expect(texts(setServings(setServings(draft(), '4'), '2'))).toEqual([
      '0.5',
      '2',
      '',
    ]);
  });
});

describe('editRow and toggleRow', () => {
  it('marks a hand edit', () => {
    const value = editRow(draft(), 0, { unit: 'PCS' });
    expect(value.rows[0]).toMatchObject({ unit: 'PCS', edited: true });
    expect(value.rows[0].quantityText).toBe('0.5');
  });

  it('flips only the tick', () => {
    const value = toggleRow(draft(), 1);
    expect(value.rows[1]).toEqual({ ...draft().rows[1], ticked: false });
    expect(toggleRow(value, 1).rows[1].ticked).toBe(true);
  });
});

describe('addToListBody', () => {
  it('sends the ticked rows with their amounts', () => {
    const value = toggleRow(setServings(draft(), '4'), 1);
    const result = addToListBody(value);

    expect(result).toEqual({
      ok: true,
      count: 2,
      body: {
        items: [
          { clientId: 'c1', kindId: 'k1', quantity: 1, unit: 'KG' },
          { clientId: 'c3', kindId: 'k3' },
        ],
      },
    });
    if (result.ok) {
      expect(() => addRecipeToListValidator.parse(result.body)).not.toThrow();
    }
  });

  it('reads a decimal comma', () => {
    const result = addToListBody(editRow(draft(), 0, { quantityText: '0,5' }));
    expect(result.ok && result.body.items[0].quantity).toBe(0.5);
  });

  it('names an ingredient whose amount cannot be sent', () => {
    for (const text of ['0', '1.2345', 'abc', '150000']) {
      expect(
        addToListBody(editRow(draft(), 1, { quantityText: text }))
      ).toEqual({ ok: false, error: 'Check the amount of Onions' });
    }
  });

  it('names an amount scaled past the limit', () => {
    const big = addToListDraft(
      {
        ...recipe,
        servings: 1,
        ingredients: [ingredient('k1', 'Rice', 5000, 'KG')],
      },
      () => 'c'
    );
    expect(addToListBody(setServings(big, '50'))).toEqual({
      ok: false,
      error: 'Check the amount of Rice',
    });
  });

  it("ignores an unticked row's amount", () => {
    const value = toggleRow(editRow(draft(), 1, { quantityText: 'abc' }), 1);
    expect(addToListBody(value).ok).toBe(true);
  });

  it('wants at least one ticked row', () => {
    let value = draft();
    for (const index of [0, 1, 2]) value = toggleRow(value, index);
    expect(addToListBody(value)).toEqual({
      ok: false,
      error: 'Tick at least one item',
    });
  });

  it('sends the same client ids on a second tap', () => {
    const value = draft();
    expect(addToListBody(value)).toEqual(addToListBody(value));
  });
});

describe('addedMessage', () => {
  it('counts the items and names the dish', () => {
    expect(addedMessage(3, 'Chicken curry')).toBe(
      'Added 3 items from Chicken curry'
    );
    expect(addedMessage(1, 'Chicken curry')).toBe(
      'Added 1 item from Chicken curry'
    );
  });
});

describe('showsUnit', () => {
  it('hides the unit while the amount is blank', () => {
    expect(showsUnit({ quantityText: '' })).toBe(false);
    expect(showsUnit({ quantityText: '   ' })).toBe(false);
  });

  it('shows it once an amount is typed, readable or not', () => {
    expect(showsUnit({ quantityText: '2' })).toBe(true);
    expect(showsUnit({ quantityText: 'abc' })).toBe(true);
  });
});
