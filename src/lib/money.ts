import {
  Prisma,
  type FinancialAccount,
  type Transaction,
} from '@/generated/prisma';

/**
 * Money is stored as DECIMAL(14,2) and read as Prisma.Decimal; server
 * arithmetic stays in Decimal. What leaves the server (API responses, props
 * of client components) is a plain number with at most 2 decimals, so client
 * code keeps working with numbers (household spec, "Money in code").
 */

/** The value of a Decimal amount as a number, rounded to cents. */
export function moneyToNumber(value: Prisma.Decimal): number {
  return value.toDecimalPlaces(2).toNumber();
}

/** A Decimal of zero, for sums that start empty. */
export const ZERO = new Prisma.Decimal(0);

/** `T` with every Decimal in it, however deep, typed as a number. */
export type MoneyAsNumber<T> = T extends Prisma.Decimal
  ? number
  : T extends Date
    ? T
    : T extends readonly (infer U)[]
      ? MoneyAsNumber<U>[]
      : T extends object
        ? { [K in keyof T]: MoneyAsNumber<T[K]> }
        : T;

/** An account as the API sends it and client components receive it. */
export type FinancialAccountJson = MoneyAsNumber<FinancialAccount>;

/** A transaction as the API sends it and client components receive it. */
export type TransactionJson = MoneyAsNumber<Transaction>;

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * A copy of `value` with every Decimal in it converted by `moneyToNumber`:
 * nested objects and arrays too, Dates and other values kept as they are.
 * Call it on anything that leaves the server: `NextResponse.json` would write
 * a Decimal as a string, and Next refuses a Decimal as a client component's
 * prop.
 */
export function toJsonMoney<T>(value: T): MoneyAsNumber<T> {
  return convert(value) as MoneyAsNumber<T>;
}

function convert(value: unknown): unknown {
  if (Prisma.Decimal.isDecimal(value)) return moneyToNumber(value);
  if (Array.isArray(value)) return value.map(convert);
  if (value !== null && typeof value === 'object' && isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, convert(item)])
    );
  }
  return value;
}
