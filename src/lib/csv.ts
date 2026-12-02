// CSV for the data export (issue 1 of docs/family-plan.md): RFC 4180 quoting,
// CRLF line ends, and a UTF-8 byte order mark so Excel reads non-ASCII text.

import { Prisma } from '@/generated/prisma';

/** A Prisma.Decimal is money: written with two decimals, as `12.30`. */
export type CsvCell =
  | string
  | number
  | Prisma.Decimal
  | Date
  | null
  | undefined;

// A spreadsheet runs a cell starting with one of these as a formula. Text the
// user typed (names, descriptions) gets a leading apostrophe so it stays text.
// Numbers and money are written by us and never pass through this check, so a
// negative balance stays `-12.30` and still adds up in a spreadsheet.
const FORMULA_START = /^[=+\-@\t\r]/;
// `;` too: Excel splits on it in locales whose list separator is `;`, and an
// unquoted `a;=1+1` would put a live formula in the second cell.
const NEEDS_QUOTES = /[",;\r\n]/;

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) {
    return '';
  }

  let text: string;
  if (value instanceof Date) {
    text = value.toISOString();
  } else if (typeof value === 'number') {
    text = String(value);
  } else if (Prisma.Decimal.isDecimal(value)) {
    text = value.toFixed(2);
  } else {
    text = FORMULA_START.test(value) ? `'${value}` : value;
  }

  return NEEDS_QUOTES.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvCell[])[]
): string {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** A download response named `money-manager-<name>-<yyyy-mm-dd>.csv`. */
export function csvDownload(name: string, csv: string, now = new Date()) {
  const filename = `money-manager-${name}-${now.toISOString().slice(0, 10)}.csv`;
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
