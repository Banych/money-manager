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

/**
 * A value made safe for a Prisma `equals`/`startsWith` with
 * `mode: 'insensitive'`, which Prisma sends to Postgres as `ILIKE` without
 * escaping: `%`, `_` and `\` would otherwise act as wildcards and the escape
 * character, so "Milk 3.5%" would match "Milk 3.5% lactose-free". Postgres's
 * default `LIKE` escape character is the backslash.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}
