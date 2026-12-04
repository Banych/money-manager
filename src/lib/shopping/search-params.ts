/**
 * A query parameter as one string: Next gives `string[]` when it repeats
 * (`?tag=a&tag=b`); the first value is used, none is ''.
 */
export function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}
