import { describe, expect, it } from 'vitest';
import { recipeValidator } from '@/lib/validators/recipe.validator';

const ingredient = { kindId: 'k1' };
const recipe = (overrides: Record<string, unknown> = {}) => ({
  name: 'Chicken curry',
  servings: 2,
  ingredients: [ingredient],
  ...overrides,
});
const ok = (input: unknown) => recipeValidator.safeParse(input).success;

describe('recipeValidator', () => {
  it('accepts a recipe and normalises its name', () => {
    const parsed = recipeValidator.parse(
      recipe({ name: '  Chicken   curry ', method: '' })
    );
    expect(parsed.name).toBe('Chicken curry');
    expect(parsed.method).toBeNull();
    expect(recipeValidator.parse(recipe()).method).toBeNull();
    expect(
      recipeValidator.parse(recipe({ method: '  \n ' })).method
    ).toBeNull();
    expect(recipeValidator.parse(recipe({ method: 'Fry.' })).method).toBe(
      'Fry.'
    );
  });

  it('refuses a name outside 1–80 characters', () => {
    expect(ok(recipe({ name: '   ' }))).toBe(false);
    expect(ok(recipe({ name: 'a'.repeat(81) }))).toBe(false);
    expect(ok(recipe({ name: 'a'.repeat(80) }))).toBe(true);
  });

  it('refuses servings 0, 51 or 2.5', () => {
    for (const servings of [0, 51, 2.5]) {
      expect(ok(recipe({ servings }))).toBe(false);
    }
    expect(ok(recipe({ servings: 50 }))).toBe(true);
  });

  it('refuses no ingredients and 101 ingredients', () => {
    expect(ok(recipe({ ingredients: [] }))).toBe(false);
    const many = Array.from({ length: 101 }, (_, i) => ({ kindId: `k${i}` }));
    expect(ok(recipe({ ingredients: many }))).toBe(false);
  });

  it('refuses a method over 5,000 characters', () => {
    expect(ok(recipe({ method: 'a'.repeat(5001) }))).toBe(false);
  });

  it('needs exactly one of kindId and kindName per ingredient', () => {
    expect(ok(recipe({ ingredients: [{}] }))).toBe(false);
    expect(
      ok(recipe({ ingredients: [{ kindId: 'k1', kindName: 'Onions' }] }))
    ).toBe(false);
    const parsed = recipeValidator.parse(
      recipe({ ingredients: [{ kindName: ' Red  onions ', categoryId: 'c1' }] })
    );
    expect(parsed.ingredients[0]).toEqual({
      kindName: 'Red onions',
      categoryId: 'c1',
    });
  });

  it('takes a quantity and a unit together or neither', () => {
    expect(ok(recipe({ ingredients: [{ kindId: 'k1', quantity: 1 }] }))).toBe(
      false
    );
    expect(ok(recipe({ ingredients: [{ kindId: 'k1', unit: 'KG' }] }))).toBe(
      false
    );
    expect(
      ok(recipe({ ingredients: [{ kindId: 'k1', quantity: 1, unit: 'KG' }] }))
    ).toBe(true);
  });

  it('refuses a quantity of 0, 100001 or 1.2345', () => {
    for (const quantity of [0, 100001, 1.2345]) {
      expect(
        ok(recipe({ ingredients: [{ kindId: 'k1', quantity, unit: 'G' }] }))
      ).toBe(false);
    }
  });

  it('refuses a note over 200 characters and drops an empty one', () => {
    expect(
      ok(recipe({ ingredients: [{ kindId: 'k1', note: 'a'.repeat(201) }] }))
    ).toBe(false);
    const parsed = recipeValidator.parse(
      recipe({ ingredients: [{ kindId: 'k1', note: '' }] })
    );
    expect(parsed.ingredients[0].note).toBeUndefined();
  });
});
