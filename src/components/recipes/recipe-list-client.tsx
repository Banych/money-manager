'use client';

import { Input } from '@/components/ui/input';
import type { RecipeSummaryJson } from '@/lib/queries/recipes';
import { filterRecipes } from '@/lib/recipes/recipe-form';
import Link from 'next/link';
import { useState } from 'react';

/** The recipe list with its name filter. */
export default function RecipeListClient({
  recipes,
}: {
  recipes: RecipeSummaryJson[];
}) {
  const [query, setQuery] = useState('');

  if (recipes.length === 0) {
    return <p className="text-muted-foreground">No recipes yet.</p>;
  }

  const shown = filterRecipes(recipes, query);

  return (
    <div className="space-y-3">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Filter by name"
        aria-label="Filter recipes"
        autoComplete="off"
        className="h-11"
      />
      {shown.length === 0 ? (
        <p className="text-muted-foreground">
          No recipe matches “{query.trim()}”.
        </p>
      ) : (
        <ul className="bg-card divide-y rounded-lg border">
          {shown.map((recipe) => (
            <li key={recipe.id}>
              <Link
                href={`/shopping/recipes/${recipe.id}`}
                className="flex min-h-14 flex-col justify-center px-3 py-2"
              >
                <span className="text-foreground font-medium">
                  {recipe.name}
                </span>
                <span className="text-muted-foreground text-sm">
                  Serves {recipe.servings} · {recipe.ingredientCount}{' '}
                  {recipe.ingredientCount === 1 ? 'ingredient' : 'ingredients'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
