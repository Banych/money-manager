import { describe, expect, it } from 'vitest';

import type { WeekTotals } from '@/lib/queries/transactions';
import {
  followCurrentWeek,
  currentWeek,
  hasNextWeek,
  jumpStep,
  stripCurrency,
  swipeDirection,
  weekBars,
  weekCurrencies,
  weekFromParam,
  weekLabel,
  weekParam,
  emptyWeekText,
  weekIsEmpty,
} from '@/lib/spending-week';
import { EXPENSE_CATEGORY_COLORS, INCOME_COLOR } from '@/constants/colors';

// Sunday 6 Dec 2026, 12:00 in Berlin.
const now = new Date('2026-12-06T11:00:00.000Z');
const zone = 'Europe/Berlin';

const t = (
  day: string,
  total: number,
  category: string | null = 'Food & Groceries',
  currency = 'EUR',
  count = 1
) => ({ day, total, category, currency, count });

const week = (
  days: WeekTotals['days'],
  type: WeekTotals['type'] = 'EXPENSE'
): WeekTotals => ({
  week: '2026-11-30',
  type,
  days,
});

describe('the week shown', () => {
  it("is this week in the phone's zone", () => {
    expect(currentWeek(now, zone)).toBe('2026-11-30');
    // 00:30 on Monday 7 Dec in Berlin, still Sunday in UTC.
    expect(currentWeek(new Date('2026-12-06T23:30:00.000Z'), zone)).toBe(
      '2026-12-07'
    );
    expect(currentWeek(new Date('2026-12-06T23:30:00.000Z'), 'UTC')).toBe(
      '2026-11-30'
    );
  });

  it('reads ?week= as the Monday of any day, never past this week', () => {
    expect(weekFromParam('2026-11-26', now, zone)).toBe('2026-11-23');
    expect(weekFromParam('2026-12-09', now, zone)).toBe('2026-11-30');
    expect(weekFromParam('2026-02-30', now, zone)).toBe('2026-11-30');
    expect(weekFromParam('soon', now, zone)).toBe('2026-11-30');
    expect(weekFromParam(undefined, now, zone)).toBe('2026-11-30');
  });

  it('leaves ?week= out for this week', () => {
    expect(weekParam('2026-11-30', '2026-11-30')).toBeUndefined();
    expect(weekParam('2026-11-23', '2026-11-30')).toBe('2026-11-23');
  });

  it('stops "next" at this week', () => {
    expect(hasNextWeek('2026-11-23', '2026-11-30')).toBe(true);
    expect(hasNextWeek('2026-11-30', '2026-11-30')).toBe(false);
  });
});

describe('weekLabel', () => {
  it('names this week and last week, with their dates', () => {
    expect(weekLabel('2026-11-30', now, zone)).toBe(
      'This week, 30 Nov – 6 Dec'
    );
    expect(weekLabel('2026-11-23', now, zone)).toBe('Last week, 23–29 Nov');
    expect(weekLabel('2026-11-02', now, zone)).toBe('2–8 Nov');
  });

  it('adds the year of a week outside this one', () => {
    expect(weekLabel('2025-12-29', now, zone)).toBe('29 Dec 2025 – 4 Jan 2026');
    expect(weekLabel('2026-11-02', now, zone)).toBe('2–8 Nov');
    expect(weekLabel('2025-12-22', now, zone)).toBe('22–28 Dec 2025');
  });
});

describe('the currency', () => {
  const totals = week([
    t('2026-12-01', 500, 'Food & Groceries', 'UAH', 1),
    t('2026-12-01', 3, 'Food & Groceries', 'EUR', 2),
    t('2026-12-02', 4, 'Transportation', 'EUR', 1),
  ]);

  it('orders currencies by entries, not amounts', () => {
    expect(weekCurrencies(totals)).toEqual(['EUR', 'UAH']);
  });

  it("takes the list's filter, then the picked chip, then the most entries", () => {
    expect(stripCurrency(totals, 'USD', 'UAH')).toBe('USD');
    expect(stripCurrency(totals, undefined, 'UAH')).toBe('UAH');
    expect(stripCurrency(totals, undefined, 'GBP')).toBe('EUR');
    expect(stripCurrency(totals, undefined, undefined)).toBe('EUR');
    expect(stripCurrency(week([]), undefined, undefined)).toBeNull();
  });
});

describe('weekBars', () => {
  it('stacks each day by category, biggest category of the week at the bottom', () => {
    const { total, bars } = weekBars(
      week([
        t('2026-12-01', 10, 'Transportation'),
        t('2026-12-01', 30, 'Food & Groceries'),
        t('2026-12-03', 20, 'Food & Groceries'),
        t('2026-12-03', 99, 'Food & Groceries', 'UAH'),
        t('2026-12-06', 5, null),
      ]),
      'EUR',
      now,
      zone
    );
    expect(total).toBe(65);
    expect(bars.map((b) => b.letter).join('')).toBe('MTWTFSS');
    expect(bars.map((b) => b.total)).toEqual([0, 40, 0, 20, 0, 0, 5]);
    expect(bars[1].segments).toEqual([
      {
        key: 'Food & Groceries',
        color: EXPENSE_CATEGORY_COLORS['Food & Groceries'],
        percent: 75,
      },
      {
        key: 'Transportation',
        color: EXPENSE_CATEGORY_COLORS['Transportation'],
        percent: 25,
      },
    ]);
    expect(bars[3].segments.map((s) => s.percent)).toEqual([50]);
    expect(bars[6].segments[0].key).toBe('none');
    expect(bars[0].segments).toEqual([]);
    expect(bars[1].label).toBe('Tue 1: €40.00');
    expect(bars[6].label).toBe('Today, Sun 6: €5.00');
    expect(bars.map((b) => b.isToday)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('draws days still to come empty and sums cents exactly', () => {
    const wed = new Date('2026-12-02T11:00:00.000Z');
    const { total, bars } = weekBars(
      week([t('2026-12-01', 0.1), t('2026-12-01', 0.2, 'Bills & Utilities')]),
      'EUR',
      wed,
      zone
    );
    expect(total).toBe(0.3);
    expect(bars.map((b) => b.isFuture)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it('colours income bars green', () => {
    const { bars } = weekBars(
      week([t('2026-12-01', 100, 'Salary')], 'INCOME'),
      'EUR',
      now,
      zone
    );
    expect(bars[1].segments[0].color).toBe(INCOME_COLOR);
  });

  it('shows an empty week without a currency', () => {
    const { total, bars } = weekBars(week([]), null, now, zone);
    expect(total).toBe(0);
    expect(bars[0].label).toBe('Mon 30 Nov: nothing');
    expect(bars.every((b) => b.segments.length === 0)).toBe(true);
  });
});

describe('the gestures', () => {
  it('reads a sideways swipe of 50px or more; right goes back', () => {
    expect(swipeDirection(60, 5)).toBe('previous');
    expect(swipeDirection(-60, 5)).toBe('next');
    expect(swipeDirection(40, 0)).toBeNull();
    expect(swipeDirection(60, 50)).toBeNull(); // mostly a scroll
  });

  it('loads pages until the tapped day is loaded, newest first', () => {
    const loaded = ['2026-12-06', '2026-12-04'];
    expect(jumpStep('2026-12-04', loaded, true)).toBe('scroll');
    expect(jumpStep('2026-12-01', loaded, true)).toBe('load');
    expect(jumpStep('2026-12-01', loaded, false)).toBe('missing');
    expect(jumpStep('2026-12-05', loaded, true)).toBe('missing');
    expect(jumpStep('2026-12-01', [], true)).toBe('load');
  });
});

describe('followCurrentWeek', () => {
  // Open on Sunday night, still open after Monday midnight: the strip that
  // showed "this week" moves on with it.
  it('moves a strip left on the old current week', () => {
    expect(followCurrentWeek('2026-11-30', '2026-11-30', '2026-12-07')).toBe(
      '2026-12-07'
    );
  });

  it('keeps a week the user swiped to', () => {
    expect(followCurrentWeek('2026-11-23', '2026-11-30', '2026-12-07')).toBe(
      '2026-11-23'
    );
  });
});

describe('empty days and weeks', () => {
  it('marks past days with nothing, not today with something or days to come', () => {
    const { bars } = weekBars(
      week([t('2026-12-01', 10, 'Transportation'), t('2026-12-06', 5, null)]),
      'EUR',
      now,
      zone
    );
    expect(bars.map((b) => b.isEmptyPast)).toEqual([
      true,
      false,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it('shrinks the strip only when the week has nothing in its currency', () => {
    expect(weekIsEmpty(0, null)).toBe(true);
    expect(weekIsEmpty(0, 'EUR')).toBe(true);
    expect(weekIsEmpty(12.5, 'EUR')).toBe(false);
  });

  it('says "yet" while the week is still going', () => {
    expect(emptyWeekText('2026-12-14', '2026-12-14', false)).toBe(
      'Nothing yet this week'
    );
    expect(emptyWeekText('2026-12-07', '2026-12-14', false)).toBe(
      'Nothing spent'
    );
    expect(emptyWeekText('2026-12-14', '2026-12-14', true)).toBe(
      'No income yet this week'
    );
    expect(emptyWeekText('2026-12-07', '2026-12-14', true)).toBe('No income');
  });

  it('says it is loading while another week is on its way', () => {
    expect(emptyWeekText('2026-12-07', '2026-12-14', false, true)).toBe(
      'Loading…'
    );
  });

  it('marks today with nothing, never a day still to come', () => {
    const wednesday = new Date('2026-12-02T11:00:00.000Z');
    const { bars } = weekBars(
      week([t('2026-11-30', 10, 'Transportation')]),
      'EUR',
      wednesday,
      zone
    );
    expect(bars.map((b) => b.isEmptyPast)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});
