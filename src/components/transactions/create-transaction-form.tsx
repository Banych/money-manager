'use client';

import BackButton from '@/components/back-button';
import FormPageHeader from '@/components/form-page-header';
import {
  AMOUNT_HERO_INPUT,
  AmountCurrencyName,
  AmountSymbol,
} from '@/components/transactions/amount-hero';
import CreateTransferForm from '@/components/transfers/create-transfer-form';
import { Button } from '@/components/ui/button';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import OptionalMark from '@/components/ui/optional-mark';
import { useInterceptedModal } from '@/components/ui/intercepted-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import { TransactionType } from '@/generated/prisma';
import { useAccounts } from '@/hooks/useAccounts';
import { useCreateTransaction } from '@/hooks/useTransactions';
import { createTransferKey } from '@/hooks/useTransfers';
import { useIsMutating } from '@tanstack/react-query';
import { formatMoney } from '@/lib/format-money';
import { formQueues } from '@/lib/transactions/entry-client';
import { entryQueueStore } from '@/lib/transactions/entry-queue-store';
import { isEntryQueued, keepEntry } from '@/lib/transactions/keep-entry';
import {
  amountInputText,
  categoryForType,
  ENTRY_NOT_KEPT_MESSAGE,
  ENTRY_SIGNED_OUT_MESSAGE,
  entryClientId,
  entryQueuedMessage,
  entrySubmitLabel,
  isRepeatTap,
  type EntryKind,
  parseAmountInput,
  pickDefaultAccountId,
  readLastEntry,
  rememberEntry,
  transactionAddedMessage,
} from '@/lib/transaction-entry';
import { cn, getTransactionPageTitle } from '@/lib/utils';
import {
  CreateTransactionData,
  createTransactionValidator,
} from '@/lib/validators/transaction.validator';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

/** Radix Select has no item for '' (its "no value"), so "none" gets a token. */
const NO_CATEGORY = '__none__';

/** Form controls at least 44px tall, so they are easy to tap on a phone. */
const triggerClass = cn('w-full data-[size=default]:h-11');

const KINDS: { kind: EntryKind; label: string }[] = [
  { kind: TransactionType.EXPENSE, label: 'Expense' },
  { kind: TransactionType.INCOME, label: 'Income' },
  { kind: 'TRANSFER', label: 'Transfer' },
];

type TransactionFormProps = {
  /** The kind to start on; TRANSFER opens the transfer form. */
  defaultType?: EntryKind;
  defaultAccountId?: string;
  /** An amount to start with (the balance check's missing entry). */
  defaultAmount?: number;
  /** The request's zone, for the date the server renders. */
  timeZone: string;
};

const TransactionForm = ({
  defaultType,
  defaultAccountId,
  defaultAmount,
  timeZone,
}: TransactionFormProps) => {
  const { data: accounts, isLoading: accountsLoading } = useAccounts();
  const modal = useInterceptedModal();
  const { data: session } = useSession();
  const userId = session?.user?.id;

  // The entry queue's generation at the last submit (`keepEntry()`). A ref:
  // `keep` can run from an unmounted form's last render.
  const sentIn = useRef('');

  // An entry that got no answer waits on this phone with the id it was
  // sent with (money entry queue spec); nowhere to keep it, it is said so.
  // Toast and storage only: this runs from the mutation even after the
  // form unmounted (a modal closed while the send spun).
  const keep = (input: CreateTransactionData): boolean => {
    const account = accounts?.find((a) => a.id === input.accountId);
    const result = input.clientId
      ? keepEntry(
          entryQueueStore,
          userId,
          { ...input, clientId: input.clientId },
          {
            accountName: account?.name ?? 'Unknown account',
            currency: account?.currency ?? '',
          },
          new Date().toISOString(),
          sentIn.current
        )
      : 'refused';
    if (result === 'kept') toast.success(entryQueuedMessage(input.type));
    else if (result === 'signed-out') toast.error(ENTRY_SIGNED_OUT_MESSAGE);
    else toast.error(ENTRY_NOT_KEPT_MESSAGE);
    return result === 'kept';
  };
  const { mutate: createTransaction, isPending } = useCreateTransaction({
    queue: keep,
    saved: (input) => {
      const currency = accounts?.find(
        (account) => account.id === input.accountId
      )?.currency;
      toast.success(
        transactionAddedMessage(input.type, input.amount, currency)
      );
    },
  });
  // The last submit's id and values: a resubmit of the same values reuses
  // the id (`entryClientId()`); a saved or queued entry clears it.
  const lastSend = useRef<{ id: string; valuesKey: string } | null>(null);
  // The values of the last entry saved or queued: a second tap that was
  // already on its way with them is dropped, not sent under a new id.
  const lastDone = useRef<{ valuesKey: string; at: number } | null>(null);

  const isAccountsEmpty =
    (!accounts || accounts.length === 0) && !accountsLoading;

  // The amount as typed ("12," on the way to "12,50"); the form holds the
  // parsed number. Starts empty, not at 0, unless an amount was handed in.
  const [amountText, setAmountText] = useState(
    defaultAmount === undefined ? '' : amountInputText(defaultAmount)
  );

  // Expense and Income share the entry form; Transfer has its own.
  const [isTransfer, setIsTransfer] = useState(defaultType === 'TRANSFER');
  // Switching away mid-save would unmount the transfer form and lose its
  // toast and the modal's close, while the transfer is still saved.
  const savingTransfer = useIsMutating({ mutationKey: createTransferKey }) > 0;

  const form = useForm<CreateTransactionData>({
    resolver: zodResolver(createTransactionValidator),
    defaultValues: {
      description: '',
      type:
        defaultType && defaultType !== 'TRANSFER'
          ? defaultType
          : TransactionType.EXPENSE,
      category: '',
      date: new Date().toISOString(),
      accountId: defaultAccountId || '',
      ...(defaultAmount === undefined ? {} : { amount: defaultAmount }),
    },
    mode: 'onTouched',
  });

  const selectedType = form.watch('type');
  const selectedAccountId = form.watch('accountId');
  const amountCurrency = accounts?.find(
    (account) => account.id === selectedAccountId
  )?.currency;

  // The title follows the toggle: drawn here on the full page, handed to
  // the dialog's header in the modal.
  const title = getTransactionPageTitle(isTransfer ? 'TRANSFER' : selectedType);
  const setModalTitle = modal?.setTitle;
  useEffect(() => {
    setModalTitle?.(title);
  }, [setModalTitle, title]);
  const heading = modal ? null : <FormPageHeader title={title} />;

  // Defaults remembered on this device: the last account, and the last
  // category of the starting type. Read after mount (localStorage is not
  // there during the server render), once, when the accounts are known.
  const appliedDefaults = useRef(false);
  useEffect(() => {
    if (appliedDefaults.current || !accounts) return;
    appliedDefaults.current = true;
    const last = readLastEntry(window.localStorage);
    if (!form.getValues('accountId') || defaultAccountId) {
      form.setValue(
        'accountId',
        pickDefaultAccountId(accounts, defaultAccountId, last.accountId)
      );
    }
    if (!form.getValues('category')) {
      const type = form.getValues('type');
      form.setValue('category', categoryForType(type, last.category?.[type]));
    }
  }, [accounts, defaultAccountId, form]);

  const selectKind = (kind: EntryKind) => {
    setIsTransfer(kind === 'TRANSFER');
    // The amount box is shared: the entry form takes whatever it shows now,
    // empty included (the form keeps its old value while unmounted).
    if (kind !== 'TRANSFER') {
      form.setValue('amount', parseAmountInput(amountText) as number);
    }
    if (kind !== 'TRANSFER') selectType(kind);
  };

  const selectType = (type: TransactionType) => {
    if (type === form.getValues('type')) return;
    form.setValue('type', type);
    // A category of the other type does not belong; offer this type's last.
    const current = categoryForType(type, form.getValues('category'));
    const last = readLastEntry(window.localStorage).category?.[type];
    form.setValue('category', current || categoryForType(type, last));
  };

  const onSubmit = (data: CreateTransactionData) => {
    // Clean up the data before sending
    const cleanedData = {
      ...data,
      description: data.description?.trim() || undefined,
      category: data.category?.trim() || undefined,
    };
    const valuesKey = JSON.stringify(cleanedData);
    if (isRepeatTap(lastDone.current, valuesKey, Date.now())) return;

    const send = entryClientId(lastSend.current, valuesKey, () =>
      crypto.randomUUID()
    );
    lastSend.current = send;
    sentIn.current = entryQueueStore.generation();
    const input = { ...cleanedData, clientId: send.id };

    // Saved or queued: ready for the next entry with the same account,
    // type and category.
    const done = () => {
      lastSend.current = null;
      lastDone.current = { valuesKey, at: Date.now() };
      rememberEntry(window.localStorage, {
        accountId: cleanedData.accountId,
        type: cleanedData.type,
        category: cleanedData.category,
      });
      form.reset({
        description: '',
        type: cleanedData.type,
        category: cleanedData.category ?? '',
        date: new Date().toISOString(),
        accountId: cleanedData.accountId,
      });
      setAmountText('');
      modal?.onClose();
    };

    if (navigator.onLine === false) {
      if (keep(input)) done();
      return;
    }
    createTransaction(input, {
      // The toast is the hook's `saved`, which runs even after an unmount.
      onSuccess: () => done(),
      // Runs only while the form is mounted, after the hook's `keep`.
      onError: (error) => {
        if (
          formQueues(error) &&
          userId &&
          isEntryQueued(entryQueueStore.read(userId), input.clientId)
        ) {
          done();
        }
      },
    });
  };

  const kindToggle = (
    <div>
      {/* The buttons say what they are; the group is named for screen readers. */}
      <div
        role="group"
        aria-label="Type"
        className="grid grid-cols-3 gap-2"
      >
        {KINDS.map(({ kind, label }) => {
          const pressed = isTransfer
            ? kind === 'TRANSFER'
            : kind === selectedType;
          return (
            <Button
              key={kind}
              type="button"
              variant={pressed ? 'default' : 'outline'}
              aria-pressed={pressed}
              className="h-11"
              disabled={savingTransfer || isPending}
              onClick={() => selectKind(kind)}
            >
              {label}
            </Button>
          );
        })}
      </div>
    </div>
  );

  if (isTransfer) {
    return (
      <div className="space-y-6">
        {heading}
        {kindToggle}
        {accountsLoading || !accounts ? (
          <div className="py-4 text-center">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <CreateTransferForm
            accounts={accounts}
            defaultFromAccountId={pickDefaultAccountId(
              accounts,
              defaultAccountId,
              // Rendered on the server too (`?type=TRANSFER`), where
              // there is no storage; the client render reads it.
              typeof window === 'undefined'
                ? undefined
                : readLastEntry(window.localStorage).accountId
            )}
            amountText={amountText}
            onAmountText={setAmountText}
            timeZone={timeZone}
          />
        )}
      </div>
    );
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6"
      >
        {heading}
        {kindToggle}

        {/* Amount */}
        <FormField
          control={form.control}
          name="amount"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Amount
                <AmountCurrencyName currency={amountCurrency} />
              </FormLabel>
              {/* The form's hero: the figure large and condensed, the
                  account's currency before it, a line under it for focus. */}
              <div className="flex items-baseline gap-1">
                <AmountSymbol currency={amountCurrency} />
                <FormControl>
                  {/* text + inputMode: a decimal keypad on both phones; type
                      "number" gives iOS no decimal key and drops a comma. */}
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    autoFocus
                    placeholder="0.00"
                    className={AMOUNT_HERO_INPUT}
                    name={field.name}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    value={amountText}
                    onChange={(e) => {
                      setAmountText(e.target.value);
                      field.onChange(parseAmountInput(e.target.value));
                    }}
                  />
                </FormControl>
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Account Selection */}
        {accountsLoading ? (
          <div className="py-4 text-center">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : isAccountsEmpty ? (
          <div className="py-8 text-center">
            <p className="text-muted-foreground">
              You need to create an account first before adding transactions.
            </p>
            <Button
              asChild
              className="mt-4"
            >
              <Link href="/accounts/new">Create account</Link>
            </Button>
          </div>
        ) : (
          <FormField
            control={form.control}
            name="accountId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Account</FormLabel>
                <Select
                  onValueChange={field.onChange}
                  value={field.value}
                >
                  <FormControl>
                    <SelectTrigger className={triggerClass}>
                      <SelectValue placeholder="Select an account" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {accounts?.map((account) => (
                      <SelectItem
                        key={account.id}
                        value={account.id}
                      >
                        {account.name} (
                        {formatMoney(account.balance, account.currency)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {/* Description */}
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Note <OptionalMark />
              </FormLabel>
              <FormControl>
                <Input
                  placeholder="What was it? e.g. Lidl"
                  className="h-11"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Category */}
        <FormField
          control={form.control}
          name="category"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Category <OptionalMark />
              </FormLabel>
              <Select
                onValueChange={(value) =>
                  field.onChange(value === NO_CATEGORY ? '' : value)
                }
                // None shows as "No category", as on the edit form: it is a
                // choice, not a field left blank.
                value={field.value || NO_CATEGORY}
              >
                <FormControl>
                  <SelectTrigger className={triggerClass}>
                    <SelectValue placeholder="Select a category" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {/* A remembered category is preselected; this clears it. */}
                  <SelectItem value={NO_CATEGORY}>No category</SelectItem>
                  {DEFAULT_CATEGORIES[selectedType]?.map((category) => (
                    <SelectItem
                      key={category}
                      value={category}
                    >
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Date */}
        <FormField
          control={form.control}
          name="date"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Date</FormLabel>
              <FormControl>
                <DateTimePicker
                  {...field}
                  className="h-11"
                  onChange={(date) => {
                    field.onChange(date ? date.toISOString() : '');
                  }}
                  value={field.value ? new Date(field.value) : new Date()}
                  timeZone={timeZone}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Form Actions: in the modal they stay at the bottom of its scroll
            area, so "Save" is reachable on a short phone screen without
            scrolling (on the page, the phone's bottom bar would cover them). */}
        <div
          className={cn(
            'flex gap-3 pt-4',
            modal && 'sticky bottom-0 z-10 bg-background pb-1'
          )}
        >
          <BackButton
            label="Cancel"
            className="h-11 flex-1"
          />
          <Button
            type="submit"
            disabled={isPending}
            className="h-11 flex-1"
          >
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {entrySubmitLabel(selectedType)}
          </Button>
        </div>
      </form>
    </Form>
  );
};

TransactionForm.displayName = 'TransactionForm';

export default TransactionForm;
