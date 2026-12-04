/**
 * A name as stored: trimmed, with every run of whitespace collapsed to one
 * space, case kept. Category, kind, shop, brand and product names all go
 * through it before a write; their unique indexes compare lower(name), so
 * "chicken  wings" and "Chicken wings" are the same name (shopping spec,
 * "Rules the model carries").
 */
export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}
