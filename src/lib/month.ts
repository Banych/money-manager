/**
 * A calendar month for the report, in UTC. Home counts its month in the
 * phone's own zone (`zonedMonth()` in `src/lib/time-zone.ts`), so the two can
 * differ at the month's edges until the report moves to the phone's zone in
 * its own PR (UI redesign spec, "Settled after the builder check").
 * `from` is its first instant and `to` its last millisecond, matching the
 * transaction list's inclusive `from`/`to` filter.
 */
export interface Month {
  /** `YYYY-MM`, as in the report's `?month=`. */
  key: string;
  from: Date;
  to: Date;
  previous: string;
  next: string;
  /** "December 2026". */
  label: string;
}

const KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

const keyOf = (year: number, monthIndex: number) => {
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** The month `?month=` names, else the current one (a bad value too). */
export function parseMonth(param: string | undefined, now = new Date()): Month {
  const match = param ? KEY.exec(param) : null;
  const year = match ? Number(match[1]) : now.getUTCFullYear();
  const monthIndex = match ? Number(match[2]) - 1 : now.getUTCMonth();

  const from = new Date(Date.UTC(year, monthIndex, 1));
  const to = new Date(Date.UTC(year, monthIndex + 1, 1) - 1);
  return {
    key: keyOf(year, monthIndex),
    from,
    to,
    previous: keyOf(year, monthIndex - 1),
    next: keyOf(year, monthIndex + 1),
    label: from.toLocaleDateString('en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  };
}
