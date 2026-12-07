import { localDay } from '@/lib/time-zone';
import { describe, expect, it, vi } from 'vitest';

import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';
import {
  BULK_WEEK,
  balanceReport,
  formatSuccessTest,
  habitReport,
  readSuccessTest,
  trialWeeks,
} from '@/lib/trial/success-test';

const D = (value: string | number) => new Prisma.Decimal(value);
const zone = 'Europe/Berlin';
const weeks = trialWeeks('2026-12-09', zone, 4);
const afterTrial = new Date('2027-02-01T00:00:00Z');

const vlad = { id: 'u1', name: 'Vlad B', email: 'v@example.com' };
const partner = { id: 'u2', name: null, email: 'partner@example.com' };

/** One entry per week for `userId`, at noon on each week's first day. */
const weekly = (userId: string) =>
  weeks.map((w) => ({
    userId,
    createdAt: new Date(w.from.getTime() + 12 * 3_600_000),
  }));

describe('trialWeeks', () => {
  it('makes 7-day weeks from midnight in the zone', () => {
    expect(weeks.map((w) => [w.firstDay, w.lastDay])).toEqual([
      ['2026-12-09', '2026-12-15'],
      ['2026-12-16', '2026-12-22'],
      ['2026-12-23', '2026-12-29'],
      ['2026-12-30', '2027-01-05'],
    ]);
    // Berlin is UTC+1 in December.
    expect(weeks[0].from.toISOString()).toBe('2026-12-08T23:00:00.000Z');
    expect(weeks[3].to.toISOString()).toBe('2027-01-05T22:59:59.999Z');
  });

  it('leaves no gap between weeks, across a clock change', () => {
    const spring = trialWeeks('2026-03-25', zone, 2); // DST starts 03-29
    expect(spring[1].from.getTime()).toBe(spring[0].to.getTime() + 1);
    expect(spring[0].to.getTime() - spring[0].from.getTime() + 1).toBe(
      (7 * 24 - 1) * 3_600_000
    );
  });

  it('refuses a bad day or week count', () => {
    expect(() => trialWeeks('2026-13-01', zone, 4)).toThrow('Not a day');
    expect(() => trialWeeks('2026-12-09', zone, 0)).toThrow('week count');
  });
});

describe('habitReport', () => {
  it('passes when both logged in every week', () => {
    const report = habitReport(
      [vlad, partner],
      [...weekly('u1'), ...weekly('u2')],
      weeks,
      afterTrial
    );
    expect(report.verdict).toBe('PASS');
    expect(report.rows.map((r) => [r.member, r.counts])).toEqual([
      ['Vlad', [1, 1, 1, 1]],
      ['partner', [1, 1, 1, 1]],
    ]);
  });

  it('fails a member who missed one week', () => {
    const report = habitReport(
      [vlad, partner],
      [...weekly('u1'), ...weekly('u2').filter((_, i) => i !== 2)],
      weeks,
      afterTrial
    );
    expect(report.verdict).toBe('FAIL');
    expect(report.rows[1]).toMatchObject({
      counts: [1, 1, 0, 1],
      passed: false,
    });
  });

  it('counts an entry at local midnight in the week it starts', () => {
    const entries = [
      { userId: 'u1', createdAt: weeks[1].from },
      { userId: 'u1', createdAt: weeks[0].to },
    ];
    const report = habitReport([vlad], entries, weeks, afterTrial);
    expect(report.rows[0].counts).toEqual([1, 1, 0, 0]);
  });

  it('is not finished mid-trial when no ended week was missed', () => {
    const now = new Date(weeks[1].to.getTime() + 1000);
    const both = (n: number) => [
      ...weekly('u1').slice(0, n),
      ...weekly('u2').slice(0, n),
    ];
    const report = habitReport([vlad, partner], both(2), weeks, now);
    expect(report.verdict).toBe('NOT FINISHED');
    expect(
      habitReport(
        [vlad, partner],
        [...weekly('u1').slice(1, 2), ...weekly('u2').slice(0, 2)],
        weeks,
        now
      ).verdict
    ).toBe('FAIL');
  });

  it('ignores entries by non-members and fails with no members', () => {
    const report = habitReport([vlad], weekly('stranger'), weeks, afterTrial);
    expect(report.rows[0].counts).toEqual([0, 0, 0, 0]);
    expect(habitReport([], [], weeks, afterTrial).verdict).toBe('FAIL');
  });

  it('fails a household where one partner has no user row', () => {
    const report = habitReport([vlad], weekly('u1'), weeks, afterTrial);
    expect(report.rows[0].passed).toBe(true);
    expect(report).toMatchObject({ verdict: 'FAIL', missingMembers: true });
  });

  it('flags a week that looks like an import', () => {
    const bulk = Array.from({ length: BULK_WEEK }, () => weekly('u1')[1]);
    const report = habitReport(
      [vlad],
      [...weekly('u1'), ...bulk],
      weeks,
      afterTrial
    );
    expect(report.rows[0].bulkWeeks).toEqual([2]);
  });
});

describe('balanceReport', () => {
  const accounts = [
    {
      id: 'a1',
      name: 'Card',
      currency: 'EUR',
      balance: D('80.10'),
      openingBalance: D('100'),
    },
    {
      id: 'a2',
      name: 'Cash',
      currency: 'EUR',
      balance: D('20'),
      openingBalance: D('0'),
    },
    {
      id: 'a3',
      name: 'Zloty',
      currency: 'PLN',
      balance: D('5'),
      openingBalance: D('5'),
    },
  ];
  const sums = [
    { accountId: 'a1', type: TransactionType.EXPENSE, sum: D('30.20') },
    { accountId: 'a1', type: TransactionType.INCOME, sum: D('10.30') },
    { accountId: 'a2', type: TransactionType.INCOME, sum: D('19.99') },
    { accountId: 'a3', type: TransactionType.EXPENSE, sum: null },
  ];

  it('recomputes each balance and flags a difference', () => {
    const { rows } = balanceReport(accounts, sums);
    expect(
      rows.map((r) => [
        r.name,
        r.recomputed.toFixed(2),
        r.difference.toFixed(2),
      ])
    ).toEqual([
      ['Card', '80.10', '0.00'],
      ['Cash', '19.99', '0.01'],
      ['Zloty', '5.00', '0.00'],
    ]);
  });

  it('totals stored balances per currency, never across', () => {
    const { totals } = balanceReport(accounts, sums);
    expect(totals.map((t) => [t.currency, t.total.toFixed(2)])).toEqual([
      ['EUR', '100.10'],
      ['PLN', '5.00'],
    ]);
  });
});

describe('readSuccessTest', () => {
  function fakeDb() {
    const fake = {
      user: {
        findMany: vi.fn().mockResolvedValue([
          { ...vlad, householdId: 'h1' },
          { ...partner, householdId: 'h1' },
          {
            id: 'u9',
            name: 'Other',
            email: 'o@example.com',
            householdId: 'h2',
          },
        ]),
      },
      transaction: {
        findMany: vi.fn().mockResolvedValue([
          {
            userId: 'u1',
            createdAt: weekly('u1')[0].createdAt,
            account: { householdId: 'h1' },
          },
          {
            userId: 'u9',
            createdAt: weekly('u9')[0].createdAt,
            account: { householdId: 'h2' },
          },
        ]),
        groupBy: vi.fn().mockResolvedValue([
          {
            accountId: 'a1',
            type: TransactionType.EXPENSE,
            _sum: { amount: D(5) },
          },
          {
            accountId: 'a9',
            type: TransactionType.EXPENSE,
            _sum: { amount: D(7) },
          },
        ]),
      },
      accountCheck: {
        findMany: vi.fn().mockResolvedValue([
          {
            accountId: 'a1',
            householdId: 'h1',
            checkedAt: new Date('2026-12-10T09:00:00Z'),
            bankBalance: D(95),
            appBalance: D(95),
            userId: 'u1',
            user: { name: 'Vlad Banykin', email: 'v@example.com' },
          },
          {
            accountId: 'a9',
            householdId: 'h2',
            checkedAt: new Date('2026-12-10T09:00:00Z'),
            bankBalance: D(1),
            appBalance: D(2),
            userId: 'u9',
            user: { name: null, email: 'o@example.com' },
          },
        ]),
      },
      financialAccount: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'a1',
            name: 'Card',
            currency: 'EUR',
            balance: D(95),
            openingBalance: D(100),
            householdId: 'h1',
          },
          {
            id: 'a9',
            name: 'Theirs',
            currency: 'EUR',
            balance: D(1),
            openingBalance: D(8),
            householdId: 'h2',
          },
        ]),
      },
    };
    return { fake, db: fake as unknown as PrismaClient };
  }

  it('reads the trial window and splits everything by household', async () => {
    const { fake, db } = fakeDb();
    const households = await readSuccessTest(db, weeks);

    expect(fake.user.findMany.mock.calls[0][0].where).toEqual({
      householdId: { not: null },
    });
    expect(fake.transaction.findMany.mock.calls[0][0].where).toEqual({
      createdAt: { gte: weeks[0].from, lte: weeks[3].to },
      // A transfer's in side is left out, so the transfer counts once.
      transferIn: { is: null },
    });
    expect(households.map((h) => h.householdId)).toEqual(['h1', 'h2']);
    const [h1] = households;
    expect(h1.members.map((m) => m.id)).toEqual(['u1', 'u2']);
    expect(h1.entries).toEqual([
      { userId: 'u1', createdAt: weekly('u1')[0].createdAt },
    ]);
    expect(h1.accounts.map((a) => a.id)).toEqual(['a1']);
    expect(h1.sums).toEqual([
      { accountId: 'a1', type: TransactionType.EXPENSE, sum: D(5) },
    ]);
    expect(fake.accountCheck.findMany.mock.calls[0][0]).toMatchObject({
      distinct: ['accountId'],
      orderBy: [{ accountId: 'asc' }, { checkedAt: 'desc' }],
    });
    expect(h1.checks).toEqual([
      {
        accountId: 'a1',
        checkedAt: new Date('2026-12-10T09:00:00Z'),
        bankBalance: D(95),
        appBalance: D(95),
        by: 'Vlad',
      },
    ]);
    expect(households[1].checks.map((c) => c.by)).toEqual(['o']);
  });

  it('counts a transfer once in the habit and fully in the balances', async () => {
    const { fake, db } = fakeDb();
    await readSuccessTest(db, weeks);

    expect(fake.transaction.findMany.mock.calls[0][0].where).toMatchObject({
      transferIn: { is: null },
    });
    // The balance check sums every entry, both sides of a transfer included,
    // as recomputeAccountBalance() does.
    expect(fake.transaction.groupBy.mock.calls[0][0]).not.toHaveProperty(
      'where'
    );
  });
});

describe('formatSuccessTest', () => {
  it('prints the habit table, the verdict and the balances', () => {
    const text = formatSuccessTest(
      [
        {
          householdId: 'h1',
          members: [vlad, partner],
          entries: [...weekly('u1'), ...weekly('u2')],
          accounts: [
            {
              id: 'a1',
              name: 'Card',
              currency: 'EUR',
              balance: D(90),
              openingBalance: D(100),
            },
          ],
          sums: [{ accountId: 'a1', type: TransactionType.EXPENSE, sum: D(5) }],
          checks: [],
        },
      ],
      weeks,
      zone,
      afterTrial
    );
    expect(text).toContain('W1 2026-12-09..2026-12-15');
    expect(text).toContain('Vlad\t1\t1\t1\t1\tok');
    expect(text).toContain('Habit: PASS');
    expect(text).toContain('Card\tEUR\t90.00\t95.00\tOFF BY -5.00\tnever');
    expect(text).toContain('last bank check');
    expect(text).toContain('  EUR\t90.00');
    expect(text).not.toContain('expected');
  });

  it("prints each account's last bank check, matched or off", () => {
    const account = (id: string, name: string) => ({
      id,
      name,
      currency: 'EUR',
      balance: D(10),
      openingBalance: D(10),
    });
    const text = formatSuccessTest(
      [
        {
          householdId: 'h1',
          members: [vlad, partner],
          entries: [],
          accounts: [account('a1', 'Card'), account('a2', 'Cash')],
          sums: [],
          checks: [
            {
              accountId: 'a1',
              checkedAt: new Date('2026-12-09T23:30:00Z'),
              bankBalance: D('549.27'),
              appBalance: D('549.27'),
              by: 'Vlad',
            },
            {
              accountId: 'a2',
              checkedAt: new Date('2026-12-10T09:00:00Z'),
              bankBalance: D('12.40'),
              appBalance: D('9.20'),
              by: 'Partner',
            },
          ],
        },
      ],
      weeks,
      zone,
      afterTrial
    );
    expect(text).toContain(
      `Card\tEUR\t10.00\t10.00\tok\t${localDay(new Date('2026-12-09T23:30:00Z'), zone)} Vlad bank 549.27 app 549.27 ok`
    );
    expect(text).toContain(
      '2026-12-10 Partner bank 12.40 app 9.20 OFF BY 3.20'
    );
  });

  it('says when a partner is missing', () => {
    const text = formatSuccessTest(
      [
        {
          householdId: 'h1',
          members: [vlad],
          entries: weekly('u1'),
          accounts: [],
          sums: [],
          checks: [],
        },
      ],
      weeks,
      zone,
      afterTrial
    );
    expect(text).toContain('1 member(s) in this household, 2 expected');
    expect(text).toContain('Habit: FAIL');
  });
});
