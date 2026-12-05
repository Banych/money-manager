import type { RecipeJson, RecipeSummaryJson } from '@/lib/queries/recipes';
import {
  emptyIngredient,
  emptyRecipeDraft,
  filterRecipes,
  moveIngredient,
  pickIngredientKind,
  recipeDraft,
  recipeFormBody,
  renameIngredient,
  type IngredientDraft,
  type RecipeDraft,
} from '@/lib/recipes/recipe-form';
import { recipeValidator } from '@/lib/validators/recipe.validator';
import { describe, expect, it } from 'vitest';

let counter = 0;
const newKey = () => `key-${++counter}`;

const row = (fields: Partial<IngredientDraft>): IngredientDraft => ({
  ...emptyIngredient(newKey()),
  ...fields,
});

const draft = (fields: Partial<RecipeDraft>): RecipeDraft => ({
  name: 'Chicken curry',
  servingsText: '2',
  method: '',
  ingredients: [row({ kindId: 'k1', kindName: 'Onions' })],
  ...fields,
});

const failure = (d: RecipeDraft) => {
  const result = recipeFormBody(d);
  return result.ok ? null : result.error;
};

describe('drafts', () => {
  it('starts a new recipe with 2 servings and one empty row', () => {
    const d = emptyRecipeDraft(newKey);

    expect(d.name).toBe('');
    expect(d.servingsText).toBe('2');
    expect(d.method).toBe('');
    expect(d.ingredients).toHaveLength(1);
    expect(d.ingredients[0]).toMatchObject({
      kindId: null,
      kindName: '',
      categoryId: null,
      quantityText: '',
      unit: 'PCS',
      note: '',
    });
  });

  it('drafts a saved recipe', () => {
    const recipe: RecipeJson = {
      id: 'r1',
      name: 'Chicken curry',
      servings: 4,
      method: null,
      createdById: 'u1',
      ingredients: [
        {
          id: 'i1',
          kindId: 'k1',
          kindName: 'Chicken wings',
          categoryId: 'c1',
          quantity: 0.125,
          unit: 'KG',
          note: 'skin on',
          position: 0,
        },
        {
          id: 'i2',
          kindId: 'k2',
          kindName: 'Salt',
          categoryId: null,
          quantity: null,
          unit: null,
          note: null,
          position: 1,
        },
      ],
    };

    const d = recipeDraft(recipe, newKey);

    expect(d.name).toBe('Chicken curry');
    expect(d.servingsText).toBe('4');
    expect(d.method).toBe('');
    expect(d.ingredients[0]).toMatchObject({
      kindId: 'k1',
      kindName: 'Chicken wings',
      categoryId: 'c1',
      quantityText: '0.125',
      unit: 'KG',
      note: 'skin on',
    });
    expect(d.ingredients[1]).toMatchObject({
      kindId: 'k2',
      kindName: 'Salt',
      quantityText: '',
      unit: 'PCS',
      note: '',
    });
    expect(d.ingredients[0].key).not.toBe(d.ingredients[1].key);
  });
});

describe('renameIngredient and pickIngredientKind', () => {
  it('drops the picked kind when the text changes', () => {
    const picked = row({ kindId: 'k1', kindName: 'Onions', categoryId: 'c1' });

    expect(renameIngredient(picked, 'Onion')).toMatchObject({
      kindId: null,
      kindName: 'Onion',
      categoryId: null,
    });
  });

  it('keeps the picked kind when the text stays the same', () => {
    const picked = row({ kindId: 'k1', kindName: 'Onions', categoryId: 'c1' });

    expect(renameIngredient(picked, 'Onions')).toMatchObject({
      kindId: 'k1',
      categoryId: 'c1',
    });
  });

  it('keeps the category chosen for a new kind while its name is edited', () => {
    const typed = row({ kindName: 'Garli', categoryId: 'c1' });

    expect(renameIngredient(typed, 'Garlic')).toMatchObject({
      kindId: null,
      kindName: 'Garlic',
      categoryId: 'c1',
    });
  });

  it('takes the id, name and category of a picked kind', () => {
    expect(
      pickIngredientKind(row({ kindName: 'oni' }), {
        id: 'k1',
        name: 'Onions',
        categoryId: 'c1',
      })
    ).toMatchObject({ kindId: 'k1', kindName: 'Onions', categoryId: 'c1' });
  });
});

describe('moveIngredient', () => {
  const rows = [
    row({ kindName: 'A' }),
    row({ kindName: 'B' }),
    row({ kindName: 'C' }),
  ];
  const names = (list: IngredientDraft[]) => list.map((r) => r.kindName);

  it('swaps neighbours', () => {
    expect(names(moveIngredient(rows, 1, -1))).toEqual(['B', 'A', 'C']);
    expect(names(moveIngredient(rows, 1, 1))).toEqual(['A', 'C', 'B']);
  });

  it('leaves the first row up and the last row down unchanged', () => {
    expect(names(moveIngredient(rows, 0, -1))).toEqual(['A', 'B', 'C']);
    expect(names(moveIngredient(rows, 2, 1))).toEqual(['A', 'B', 'C']);
  });
});

describe('recipeFormBody', () => {
  it('builds the request body', () => {
    const result = recipeFormBody(
      draft({
        name: '  Chicken   curry ',
        servingsText: '4',
        method: '   ',
        ingredients: [
          row({
            kindId: 'k1',
            kindName: 'Chicken wings',
            categoryId: 'c9',
            quantityText: '0.5',
            unit: 'KG',
          }),
          row({
            kindName: ' Coconut   milk ',
            categoryId: 'c1',
            note: '  full fat ',
          }),
        ],
      })
    );

    expect(result).toEqual({
      ok: true,
      body: {
        name: 'Chicken curry',
        servings: 4,
        method: null,
        ingredients: [
          { kindId: 'k1', quantity: 0.5, unit: 'KG' },
          { kindName: 'Coconut milk', categoryId: 'c1', note: 'full fat' },
        ],
      },
    });
    if (result.ok)
      expect(() => recipeValidator.parse(result.body)).not.toThrow();
  });

  it('keeps a method that has text, as typed', () => {
    const result = recipeFormBody(draft({ method: 'Fry the onions.\n' }));

    expect(result.ok && result.body.method).toBe('Fry the onions.\n');
  });

  it('omits the category of a new kind left without one', () => {
    const result = recipeFormBody(
      draft({ ingredients: [row({ kindName: 'Saffron' })] })
    );

    expect(result.ok && result.body.ingredients).toEqual([
      { kindName: 'Saffron' },
    ]);
  });

  it('reads an amount typed with a decimal comma', () => {
    const result = recipeFormBody(
      draft({
        ingredients: [
          row({
            kindId: 'k1',
            kindName: 'Rice',
            quantityText: '0,5',
            unit: 'KG',
          }),
        ],
      })
    );

    expect(result.ok && result.body.ingredients[0]).toEqual({
      kindId: 'k1',
      quantity: 0.5,
      unit: 'KG',
    });
  });

  it('drops blank rows', () => {
    const result = recipeFormBody(
      draft({
        ingredients: [
          row({ kindId: 'k1', kindName: 'Onions' }),
          row({ kindName: '  ', quantityText: ' ', note: '' }),
        ],
      })
    );

    expect(result.ok && result.body.ingredients).toEqual([{ kindId: 'k1' }]);
  });

  it('asks for an ingredient when every row is blank', () => {
    expect(failure(draft({ ingredients: [row({}), row({})] }))).toBe(
      'Add at least one ingredient'
    );
  });

  it('asks for the name of a row with an amount or a note', () => {
    expect(
      failure(
        draft({
          ingredients: [
            row({ kindId: 'k1', kindName: 'Onions' }),
            row({ quantityText: '2' }),
          ],
        })
      )
    ).toBe('Ingredient 2 needs a name');
    expect(failure(draft({ ingredients: [row({ note: 'chopped' })] }))).toBe(
      'Ingredient 1 needs a name'
    );
  });

  it('names the ingredient whose amount cannot be read', () => {
    for (const quantityText of ['0', '1.2345', 'abc']) {
      expect(
        failure(
          draft({ ingredients: [row({ kindName: 'Rice', quantityText })] })
        )
      ).toBe('Check the amount of Rice');
    }
  });

  it('stops the same kind twice, picked or typed in any case', () => {
    expect(
      failure(
        draft({
          ingredients: [
            row({ kindId: 'k1', kindName: 'Onions' }),
            row({ kindName: 'onions' }),
          ],
        })
      )
    ).toBe('Onions is in the recipe twice');
    expect(
      failure(
        draft({
          ingredients: [
            row({ kindId: 'k1', kindName: 'Onions' }),
            row({ kindId: 'k1', kindName: 'Onions' }),
          ],
        })
      )
    ).toBe('Onions is in the recipe twice');
  });

  it('asks for a name', () => {
    expect(failure(draft({ name: '   ' }))).toBe('Give the recipe a name');
  });

  it('refuses servings outside whole numbers from 1 to 50', () => {
    for (const servingsText of ['', '0', '51', '2.5', 'two']) {
      expect(failure(draft({ servingsText }))).toBe(
        'Servings must be a whole number from 1 to 50'
      );
    }
    const result = recipeFormBody(draft({ servingsText: ' 50 ' }));
    expect(result.ok && result.body.servings).toBe(50);
  });
});

describe('filterRecipes', () => {
  const recipes: RecipeSummaryJson[] = [
    { id: 'r1', name: 'Borscht', servings: 6, ingredientCount: 9 },
    { id: 'r2', name: 'Chicken curry', servings: 2, ingredientCount: 5 },
  ];

  it('matches anywhere in the name, ignoring case and extra spaces', () => {
    expect(filterRecipes(recipes, ' CURRY ')).toEqual([recipes[1]]);
    expect(filterRecipes(recipes, 'chicken   curry')).toEqual([recipes[1]]);
  });

  it('returns every recipe, in order, for an empty query', () => {
    expect(filterRecipes(recipes, '  ')).toEqual(recipes);
  });
});
