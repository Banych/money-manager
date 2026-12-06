import {
  ACCOUNT_PALETTE,
  accountColor,
  accountTile,
  groupByCurrency,
  lastDayEnds,
  lastEntryLabel,
  sparklinePoints,
} from '@/lib/accounts-view';
import { contrastRatio } from '@/lib/colors';
import { describe, expect, it } from 'vitest';

describe('accountColor', () => {
  it('is stable for an id and always from the palette', () => {
    const ids = ['cmx1', 'cmx2', 'abc', 'a-very-long-account-id-0001', ''];
    for (const id of ids) {
      expect(accountColor(id)).toBe(accountColor(id));
      expect(ACCOUNT_PALETTE).toContain(accountColor(id));
    }
  });

  it('spreads ids over more than one colour', () => {
    const colours = new Set(
      Array.from({ length: 20 }, (_, i) => accountColor(`acc-${i}`))
    );
    expect(colours.size).toBeGreaterThan(3);
  });
});

describe('ACCOUNT_PALETTE', () => {
  it('shows a line at 3:1 or more on the light and the dark card', () => {
    for (const colour of ACCOUNT_PALETTE) {
      expect(contrastRatio(colour, '#FFFFFF')).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(colour, '#1B1E26')).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('accountTile', () => {
  it("takes the name's first letter and readable text on the colour", () => {
    const tile = accountTile('acc-1', ' joint card');
    expect(tile.letter).toBe('J');
    expect(tile.background).toBe(accountColor('acc-1'));
    expect(['#000000', '#FFFFFF']).toContain(tile.foreground);
    expect(accountTile('x', '  ').letter).toBe('?');
  });
});

describe('sparklinePoints', () => {
  it('maps the highest value to the top and the lowest to the bottom', () => {
    expect(sparklinePoints([0, 10, 5], 60, 24, 2)).toBe('0,22 30,2 60,12');
  });

  it('draws a flat series across the middle', () => {
    expect(sparklinePoints([7, 7], 60, 24)).toBe('0,12 60,12');
  });

  it('draws nothing without values', () => {
    expect(sparklinePoints([], 60, 24)).toBe('');
  });
});

describe('lastDayEnds', () => {
  it('ends each of the last n days at its last millisecond in the zone', () => {
    const ends = lastDayEnds(
      new Date('2026-12-06T10:00:00.000Z'),
      'Europe/Berlin',
      3
    );
    expect(ends.map((d) => d.toISOString())).toEqual([
      '2026-12-04T22:59:59.999Z',
      '2026-12-05T22:59:59.999Z',
      '2026-12-06T22:59:59.999Z',
    ]);
  });

  it('gives 30 days by default', () => {
    expect(lastDayEnds(new Date(), 'UTC')).toHaveLength(30);
  });
});

describe('lastEntryLabel', () => {
  const now = new Date('2026-12-06T10:00:00.000Z');
  it('says when the last entry was, or that there is none', () => {
    expect(lastEntryLabel('2026-12-06T08:00:00.000Z', now, 'UTC')).toBe(
      'Last entry today'
    );
    expect(lastEntryLabel(new Date('2026-12-02T08:00:00Z'), now, 'UTC')).toBe(
      'Last entry 2 Dec'
    );
    expect(lastEntryLabel(null, now, 'UTC')).toBe('No entries yet');
  });
});

describe('groupByCurrency', () => {
  it('groups in the order of the totals and keeps their sums', () => {
    const groups = groupByCurrency(
      [
        { id: 'a', currency: 'USD' },
        { id: 'b', currency: 'EUR' },
        { id: 'c', currency: 'EUR' },
      ],
      [
        { currency: 'EUR', balance: 8970.4, count: 2 },
        { currency: 'USD', balance: 940, count: 1 },
      ]
    );
    expect(
      groups.map((g) => [g.currency, g.total, g.accounts.map((a) => a.id)])
    ).toEqual([
      ['EUR', 8970.4, ['b', 'c']],
      ['USD', 940, ['a']],
    ]);
  });
});
