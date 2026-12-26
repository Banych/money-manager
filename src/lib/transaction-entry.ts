import { DEFAULT_CATEGORIES } from '@/constants/categories';
import { TransactionType } from '@/generated/prisma';
import { formatMoney } from '@/lib/format-money';

/**
 * The amount typed into the add-transaction form, as the validator wants it:
 * undefined while empty ("Amount is required"), NaN when it is not a number
 * (`AMOUNT_FORMAT_MESSAGE`). A decimal comma counts as a point, since a
 * phone's decimal keypad shows a comma in many locales. More than two
 * decimals is NaN too: "1,234" is more likely a thousands separator than
 * 1.234, and the server would round it to 1.23 without a word.
 */
export const parseAmountInput = (text: string): number | undefined => {
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  if (normalized === '') return undefined;
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return Number.NaN;
  return Number(normalized);
};

/**
 * The edit form's amount: as parseAmountInput(), but an empty field is NaN
 * (refused). The edit validator treats a missing amount as "keep the old
 * one", so undefined here would save the old amount without a word.
 */
export const parseEditAmountInput = (text: string): number =>
  parseAmountInput(text) ?? Number.NaN;

/**
 * An amount handed to the add form in its URL (`?amount=3.20`, the balance
 * check's "Add the missing entry"): a positive number with at most two
 * decimals, else nothing, so a hand-made URL cannot prefill junk.
 */
export const parseAmountParam = (
  value: string | undefined
): number | undefined => {
  if (!value || !/^\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const amount = Number(value);
  return amount > 0 ? amount : undefined;
};

/** The edit form's starting text for a saved amount: "12.30", not "12.3". */
export const amountInputText = (amount: number): string => amount.toFixed(2);

/**
 * The toast after an entry is saved, in the account's own currency; without
 * a known currency it leaves the amount out rather than guess one.
 */
export const transactionAddedMessage = (
  type: TransactionType,
  amount: number,
  currency?: string
): string => {
  const label = type === TransactionType.INCOME ? 'Income' : 'Expense';
  return currency
    ? `${label} of ${formatMoney(amount, currency)} added.`
    : `${label} added.`;
};

/** The "+" form's submit button: what it saves. Transfers say "Move money". */
export const entrySubmitLabel = (type: TransactionType): string =>
  type === TransactionType.INCOME ? 'Save income' : 'Save expense';

/** The toast after an entry was queued with no signal (money entry queue spec). */
export const entryQueuedMessage = (type: TransactionType): string =>
  `No signal: the ${type === TransactionType.INCOME ? 'income' : 'expense'} is kept on this phone and sent when the signal is back.`;

/** No signal, and nowhere to keep the entry: the form keeps it instead. */
export const ENTRY_NOT_KEPT_MESSAGE =
  'No signal, and this browser cannot keep the entry. Try again when the signal is back.';

/** A sign-out, in any tab, cleared the queue while the entry was being sent. */
export const ENTRY_SIGNED_OUT_MESSAGE =
  'You signed out before this entry was sent, so it was not kept.';

/**
 * The `clientId` for a submit: the last one while the values are the same
 * (a retap after an error whose entry was in fact saved is then answered
 * with the stored entry), else a fresh one, so an id is never reused for a
 * different entry (transaction clientId spec, decision 4).
 */
export const entryClientId = (
  last: { id: string; valuesKey: string } | null,
  valuesKey: string,
  makeId: () => string
): { id: string; valuesKey: string } =>
  last && last.valuesKey === valuesKey ? last : { id: makeId(), valuesKey };

/** How long after an entry is done a submit of the same values is a double tap. */
const REPEAT_TAP_MS = 2_000;

/**
 * Whether a submit is a second tap already on its way with the values of
 * the entry just saved or queued (it would get a fresh id and be saved
 * twice). Only within a moment: the date picker can make the same values
 * again for a deliberate second entry (two coffees at the same minute).
 */
export const isRepeatTap = (
  last: { valuesKey: string; at: number } | null,
  valuesKey: string,
  now: number
): boolean =>
  !!last && last.valuesKey === valuesKey && now - last.at <= REPEAT_TAP_MS;

/** The category if it belongs to the type's list, else '' (none). */
export const categoryForType = (
  type: TransactionType,
  category: string | undefined
): string =>
  category && DEFAULT_CATEGORIES[type]?.includes(category) ? category : '';

/**
 * The account the form starts on: the one the URL asked for, else the last
 * one used on this device, else the only account; each only if it still
 * exists. '' when none applies.
 */
export const pickDefaultAccountId = (
  accounts: { id: string }[],
  requested?: string,
  lastUsed?: string
): string => {
  const exists = (id?: string) =>
    !!id && accounts.some((account) => account.id === id);
  if (exists(requested)) return requested!;
  if (exists(lastUsed)) return lastUsed!;
  return accounts.length === 1 ? accounts[0].id : '';
};

/** What the form remembers on this device between entries. */
export interface LastEntry {
  accountId?: string;
  category?: Partial<Record<TransactionType, string>>;
}

export const LAST_ENTRY_KEY = 'money-manager:last-entry';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The remembered entry; {} when there is none or it cannot be read. */
export const readLastEntry = (storage?: ReadableStorage | null): LastEntry => {
  try {
    const raw = storage?.getItem(LAST_ENTRY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    const { accountId, category } = parsed as Record<string, unknown>;
    return {
      accountId: typeof accountId === 'string' ? accountId : undefined,
      category:
        category && typeof category === 'object'
          ? (category as LastEntry['category'])
          : undefined,
    };
  } catch {
    return {};
  }
};

/**
 * Remember the account and, per type, the category of an entry just saved
 * (none clears it, so "No category" sticks too).
 * A failing storage (private mode, quota) is ignored: it is a convenience.
 */
export const rememberEntry = (
  storage: WritableStorage | null | undefined,
  entry: { accountId: string; type: TransactionType; category?: string }
) => {
  try {
    const last = readLastEntry(storage);
    const category = { ...last.category };
    if (entry.category) category[entry.type] = entry.category;
    else delete category[entry.type];
    storage?.setItem(
      LAST_ENTRY_KEY,
      JSON.stringify({ accountId: entry.accountId, category })
    );
  } catch {
    // Nothing to do: the next entry simply starts without defaults.
  }
};

/**
 * What the "+" form records: an entry of a type, or a transfer. TRANSFER is
 * UI-only; it never reaches a transaction route (transfers spec, Screens).
 */
export type EntryKind = TransactionType | 'TRANSFER';

/** The kind a URL's `?type=` asks for, else undefined. */
export const parseEntryKind = (
  value: string | undefined
): EntryKind | undefined =>
  value === 'TRANSFER' ||
  value === TransactionType.EXPENSE ||
  value === TransactionType.INCOME
    ? value
    : undefined;

/** The toast after a transfer is saved. */
export const transferAddedMessage = (
  amount: number,
  currency: string,
  toName: string
): string => `Moved ${formatMoney(amount, currency)} to ${toName}.`;

type TransferAccount = { id: string; name: string; currency: string };

/** Whether the form asks for the amount received: two different currencies. */
export const receivedNeeded = (
  from: Pick<TransferAccount, 'currency'> | undefined,
  to: Pick<TransferAccount, 'currency'> | undefined
): boolean => Boolean(from && to && from.currency !== to.currency);

/** The To choices: every account but the one the money leaves. */
export const transferTargets = <T extends { id: string }>(
  accounts: T[],
  fromAccountId: string
): T[] => accounts.filter((account) => account.id !== fromAccountId);

/** The transfer form's fields, as typed. */
export interface TransferDraft {
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  /** Used only when the currencies differ. */
  received: string;
  /** ISO */
  date: string;
  note: string;
}

export interface CreateTransferBody {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  receivedAmount?: number;
  date: string;
  description?: string;
  /** Made by the form for each new transfer; a resend reuses it. */
  clientId?: string;
}

const positiveAmount = (text: string) => {
  const amount = parseAmountInput(text);
  return amount !== undefined && Number.isFinite(amount) && amount > 0
    ? amount
    : null;
};

/** `POST /api/transfers`'s body, or the sentence that stops it. */
export const transferBody = (
  draft: TransferDraft,
  accounts: TransferAccount[]
):
  | { body: CreateTransferBody; error?: undefined }
  | { body?: undefined; error: string } => {
  const from = accounts.find((a) => a.id === draft.fromAccountId);
  const to = accounts.find((a) => a.id === draft.toAccountId);
  if (!from) return { error: 'Pick the account the money leaves' };
  if (!to) return { error: 'Pick the account the money goes to' };
  if (from.id === to.id) return { error: 'Pick two different accounts' };
  const amount = positiveAmount(draft.amount);
  if (amount === null) return { error: 'Enter the amount, like 12.50' };
  const body: CreateTransferBody = {
    fromAccountId: from.id,
    toAccountId: to.id,
    amount,
    date: draft.date,
  };
  if (receivedNeeded(from, to)) {
    const received = positiveAmount(draft.received);
    if (received === null) {
      return {
        error: `Enter the amount received in ${to.currency}, like 12.50`,
      };
    }
    body.receivedAmount = received;
  }
  const note = draft.note.trim();
  if (note) body.description = note;
  return { body };
};
