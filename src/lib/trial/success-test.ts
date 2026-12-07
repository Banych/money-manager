import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';
import { authorName, authorSelect } from '@/lib/author';
import { ZERO } from '@/lib/money';
import { addDays, dayRange, isCalendarDay, localDay } from '@/lib/time-zone';
import { notTransferInSide } from '@/lib/transactions/transfer-side';

/**
 * The trial's success test (docs/family-plan.md, "Success test"), read-only:
 * entries per author per trial week (the habit) and each account's stored
 * balance against the one its transactions give (the numbers to hold against
 * the bank apps). scripts/success-test.cjs prints it.
 */

/** Both partners (docs/family-plan.md, "Users"): fewer members is a FAIL. */
export const EXPECTED_MEMBERS = 2;

/** A week with this many entries by one author reads like an import. */
export const BULK_WEEK = 30;

export interface TrialWeek {
  /** 1-based. */
  index: number;
  firstDay: string;
  lastDay: string;
  /** First millisecond, in the trial's zone. */
  from: Date;
  /** Last millisecond, in the trial's zone. */
  to: Date;
}

/** `count` 7-day weeks from midnight on `start` (`YYYY-MM-DD`) in `zone`. */
export function trialWeeks(
  start: string,
  zone: string,
  count: number
): TrialWeek[] {
  if (!isCalendarDay(start)) throw new Error(`Not a day: ${start}`);
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`Not a week count: ${count}`);
  }
  return Array.from({ length: count }, (_, i) => {
    const firstDay = addDays(start, i * 7);
    const lastDay = addDays(firstDay, 6);
    return {
      index: i + 1,
      firstDay,
      lastDay,
      from: dayRange(firstDay, zone).from,
      to: dayRange(lastDay, zone).to,
    };
  });
}

export interface Member {
  id: string;
  name: string | null;
  email: string;
}

export interface Entry {
  userId: string;
  /** When it was logged: backdating an entry does not move it. */
  createdAt: Date;
}

export interface HabitRow {
  member: string;
  /** Entries logged in each week, in week order. */
  counts: number[];
  /** Every week that has ended has at least one entry. */
  passed: boolean;
  /** Week numbers with at least {@link BULK_WEEK} entries. */
  bulkWeeks: number[];
}

export type Verdict = 'PASS' | 'FAIL' | 'NOT FINISHED';

export interface HabitReport {
  rows: HabitRow[];
  verdict: Verdict;
  /** Fewer than {@link EXPECTED_MEMBERS} members: someone never joined. */
  missingMembers: boolean;
}

/**
 * Entries per member per week. The test passes when every member has an
 * entry in every week; while the last week has not ended a miss so far is
 * already a FAIL, and no miss is NOT FINISHED. Entries by someone outside
 * `members` are ignored. Fewer than {@link EXPECTED_MEMBERS} members is a
 * FAIL: a partner who never signed in has no user row, and would otherwise
 * drop out of the test unseen.
 */
export function habitReport(
  members: Member[],
  entries: Entry[],
  weeks: TrialWeek[],
  now: Date
): HabitReport {
  const ended = weeks.filter((w) => w.to.getTime() < now.getTime()).length;
  const rows = members.map((member) => {
    const counts = weeks.map(
      (w) =>
        entries.filter(
          (e) =>
            e.userId === member.id &&
            e.createdAt.getTime() >= w.from.getTime() &&
            e.createdAt.getTime() <= w.to.getTime()
        ).length
    );
    return {
      member: authorName(member) ?? member.id,
      counts,
      passed: counts.slice(0, ended).every((n) => n > 0),
      bulkWeeks: weeks
        .filter((_, i) => counts[i] >= BULK_WEEK)
        .map((w) => w.index),
    };
  });
  const missingMembers = rows.length < EXPECTED_MEMBERS;
  const verdict: Verdict =
    missingMembers || rows.some((r) => !r.passed)
      ? 'FAIL'
      : ended < weeks.length
        ? 'NOT FINISHED'
        : 'PASS';
  return { rows, verdict, missingMembers };
}

export interface AccountFigures {
  id: string;
  name: string;
  currency: string;
  balance: Prisma.Decimal;
  openingBalance: Prisma.Decimal;
}

export interface NetByType {
  accountId: string;
  type: TransactionType;
  sum: Prisma.Decimal | null;
}

export interface BalanceRow {
  name: string;
  currency: string;
  stored: Prisma.Decimal;
  recomputed: Prisma.Decimal;
  /** stored − recomputed; zero when the two agree. */
  difference: Prisma.Decimal;
}

/**
 * Each account's stored balance next to openingBalance + income − expense
 * (the formula of recomputeAccountBalance()), and the stored balances summed
 * per currency, never across currencies.
 */
export function balanceReport(
  accounts: AccountFigures[],
  sums: NetByType[]
): {
  rows: BalanceRow[];
  totals: { currency: string; total: Prisma.Decimal }[];
} {
  const rows = accounts.map((account) => {
    let net = ZERO;
    for (const s of sums) {
      if (s.accountId !== account.id) continue;
      const sum = s.sum ?? ZERO;
      net = s.type === TransactionType.INCOME ? net.plus(sum) : net.minus(sum);
    }
    const recomputed = account.openingBalance.plus(net).toDecimalPlaces(2);
    return {
      name: account.name,
      currency: account.currency,
      stored: account.balance,
      recomputed,
      difference: account.balance.minus(recomputed),
    };
  });
  const byCurrency = new Map<string, Prisma.Decimal>();
  for (const row of rows) {
    byCurrency.set(
      row.currency,
      (byCurrency.get(row.currency) ?? ZERO).plus(row.stored)
    );
  }
  const totals = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, total]) => ({ currency, total }));
  return { rows, totals };
}

/** An account's newest balance check (balance check spec). */
export interface LastCheck {
  accountId: string;
  checkedAt: Date;
  bankBalance: Prisma.Decimal;
  appBalance: Prisma.Decimal;
  by: string;
}

export interface HouseholdFigures {
  householdId: string;
  members: Member[];
  entries: Entry[];
  accounts: AccountFigures[];
  sums: NetByType[];
  /** Each account's newest check; an account never checked has none. */
  checks: LastCheck[];
}

type Client = PrismaClient | Prisma.TransactionClient;

/**
 * Everything the report needs, per household, in five reads. Run it inside
 * a read-only transaction (the script does).
 */
export async function readSuccessTest(
  db: Client,
  weeks: TrialWeek[]
): Promise<HouseholdFigures[]> {
  const from = weeks[0].from;
  const to = weeks[weeks.length - 1].to;
  const [users, entries, accounts, sums, checks] = await Promise.all([
    db.user.findMany({
      where: { householdId: { not: null } },
      select: { id: true, name: true, email: true, householdId: true },
      orderBy: { createdAt: 'asc' },
    }),
    db.transaction.findMany({
      // One per transfer: its out side counts, its in side does not.
      where: { createdAt: { gte: from, lte: to }, ...notTransferInSide },
      select: {
        userId: true,
        createdAt: true,
        account: { select: { householdId: true } },
      },
    }),
    db.financialAccount.findMany({
      select: {
        id: true,
        name: true,
        currency: true,
        balance: true,
        openingBalance: true,
        householdId: true,
      },
      orderBy: [{ currency: 'asc' }, { name: 'asc' }],
    }),
    db.transaction.groupBy({
      by: ['accountId', 'type'],
      _sum: { amount: true },
    }),
    db.accountCheck.findMany({
      distinct: ['accountId'],
      orderBy: [{ accountId: 'asc' }, { checkedAt: 'desc' }],
      select: {
        accountId: true,
        householdId: true,
        checkedAt: true,
        bankBalance: true,
        appBalance: true,
        userId: true,
        user: authorSelect,
      },
    }),
  ]);
  const ids = [...new Set(users.map((u) => u.householdId as string))];
  return ids.map((householdId) => {
    const own = accounts.filter((a) => a.householdId === householdId);
    const ownIds = new Set(own.map((a) => a.id));
    return {
      householdId,
      members: users
        .filter((u) => u.householdId === householdId)
        .map(({ id, name, email }) => ({ id, name, email })),
      entries: entries
        .filter((e) => e.account.householdId === householdId)
        .map(({ userId, createdAt }) => ({ userId, createdAt })),
      accounts: own.map(({ householdId: _h, ...a }) => a),
      sums: sums
        .filter((s) => ownIds.has(s.accountId))
        .map((s) => ({
          accountId: s.accountId,
          type: s.type,
          sum: s._sum.amount,
        })),
      checks: checks
        .filter((c) => c.householdId === householdId && ownIds.has(c.accountId))
        .map((c) => ({
          accountId: c.accountId,
          checkedAt: c.checkedAt,
          bankBalance: c.bankBalance,
          appBalance: c.appBalance,
          by: authorName(c.user) ?? c.userId,
        })),
    };
  });
}

const money = (d: Prisma.Decimal) => d.toFixed(2);

/** "2026-12-09 Vlad bank 549.27 app 549.27 ok", or "… OFF BY 3.20". */
function lastCheckText(check: LastCheck, zone: string): string {
  const gap = check.bankBalance.minus(check.appBalance);
  return `${localDay(check.checkedAt, zone)} ${check.by} bank ${money(check.bankBalance)} app ${money(check.appBalance)} ${gap.isZero() ? 'ok' : `OFF BY ${money(gap)}`}`;
}

/** The report as plain text for a terminal. */
export function formatSuccessTest(
  households: HouseholdFigures[],
  weeks: TrialWeek[],
  zone: string,
  now: Date
): string {
  const out: string[] = [];
  out.push(
    `Trial weeks (${zone}): ${weeks
      .map((w) => `W${w.index} ${w.firstDay}..${w.lastDay}`)
      .join(', ')}`
  );
  if (households.length === 0) out.push('', 'No household has members.');
  for (const h of households) {
    const habit = habitReport(h.members, h.entries, weeks, now);
    out.push(
      '',
      `Household ${h.householdId}`,
      '',
      '1. Habit (entries logged per week)'
    );
    out.push(
      ['member', ...weeks.map((w) => `W${w.index}`), 'result'].join('\t')
    );
    for (const row of habit.rows) {
      out.push(
        [row.member, ...row.counts, row.passed ? 'ok' : 'MISSED'].join('\t')
      );
      if (row.bulkWeeks.length > 0) {
        out.push(
          `  note: ${row.member} logged ${BULK_WEEK}+ entries in week ${row.bulkWeeks.join(', ')}: an import counts as logging; check before reading it as a habit.`
        );
      }
    }
    if (habit.missingMembers) {
      out.push(
        `  note: ${habit.rows.length} member(s) in this household, ${EXPECTED_MEMBERS} expected: has everyone signed in?`
      );
    }
    out.push(`Habit: ${habit.verdict}`);

    const { rows, totals } = balanceReport(h.accounts, h.sums);
    out.push('', '2. Numbers (hold these against the bank apps)');
    out.push(
      [
        'account',
        'currency',
        'balance',
        'from entries',
        'check',
        'last bank check',
      ].join('\t')
    );
    for (const [i, r] of rows.entries()) {
      const last = h.checks.find((c) => c.accountId === h.accounts[i].id);
      out.push(
        [
          r.name,
          r.currency,
          money(r.stored),
          money(r.recomputed),
          r.difference.isZero() ? 'ok' : `OFF BY ${money(r.difference)}`,
          last ? lastCheckText(last, zone) : 'never',
        ].join('\t')
      );
    }
    out.push('Totals per currency:');
    for (const t of totals) out.push(`  ${t.currency}\t${money(t.total)}`);
    if (totals.length === 0) out.push('  (no accounts)');
  }
  return out.join('\n');
}
