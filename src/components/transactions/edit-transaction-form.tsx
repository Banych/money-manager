'use client';

import BackButton from '@/components/back-button';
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
import { useUpdateTransaction } from '@/hooks/useTransactions';
import {
  EditTransactionData,
  EditTransactionInput,
  editTransactionValidator,
} from '@/lib/validators/transaction.validator';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  amountInputText,
  categoryForType,
  parseEditAmountInput,
} from '@/lib/transaction-entry';
import { useRouter } from 'next/navigation';
import { FC, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { TransactionJson } from '@/lib/money';

/** Radix Select allows no empty value, so "no category" needs a stand-in. */
const NO_CATEGORY = '__none__';

type EditTransactionFormProps = {
  initialTransaction: TransactionJson;
  /** The request's zone, for the date the server renders. */
  timeZone: string;
};

const EditTransactionForm: FC<EditTransactionFormProps> = ({
  initialTransaction,
  timeZone,
}) => {
  const { mutate: updateTransaction, isPending: isUpdateTransactionPending } =
    useUpdateTransaction();
  const modal = useInterceptedModal();
  const router = useRouter();
  const { data: accounts, isLoading: accountsLoading } = useAccounts();

  // A move keeps the amount, so it is offered only between accounts of the
  // same currency; the API refuses any other.
  const currentAccount = accounts?.find(
    (account) => account.id === initialTransaction.accountId
  );
  const moveTargets =
    accounts?.filter(
      (account) => account.currency === currentAccount?.currency
    ) ?? [];

  // The amount as typed; the form holds the parsed number.
  const [amountText, setAmountText] = useState(() =>
    amountInputText(initialTransaction.amount)
  );

  const form = useForm<EditTransactionInput, unknown, EditTransactionData>({
    resolver: zodResolver(editTransactionValidator),
    defaultValues: {
      id: initialTransaction.id,
      amount: initialTransaction.amount,
      description: initialTransaction.description || '',
      date: initialTransaction.date.toISOString(),
      category: initialTransaction.category ?? '',
      type: initialTransaction.type || TransactionType.EXPENSE,
      accountId: initialTransaction.accountId,
    },
    mode: 'onBlur',
  });

  const selectedType = form.watch('type');

  const onSubmit = (data: EditTransactionData) => {
    updateTransaction(data, {
      onSuccess: () => {
        // The modal goes back to the page under it; the full page goes on to
        // the entry's own page instead of staying on the form (issue 221).
        // Replace, so Back from there skips the form.
        if (modal) modal.onClose();
        else router.replace(`/transactions/${initialTransaction.id}`);
      },
    });
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-4"
      >
        <FormField
          control={form.control}
          name="type"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Type</FormLabel>
              <Select
                onValueChange={(value) => {
                  field.onChange(value);
                  // A category of the other type would still be saved while
                  // the select shows it blank (an income row "Food &
                  // Groceries" in the report): keep it only if it belongs.
                  form.setValue(
                    'category',
                    categoryForType(
                      value as TransactionType,
                      form.getValues('category') ?? undefined
                    )
                  );
                }}
                defaultValue={field.value}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select transaction type" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value={TransactionType.INCOME}>Income</SelectItem>
                  <SelectItem value={TransactionType.EXPENSE}>
                    Expense
                  </SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="amount"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Amount</FormLabel>
              <FormControl>
                {/* As in the add form: text + inputMode gives both phones
                    a decimal keypad; an empty field is refused, not kept. */}
                <Input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  name={field.name}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={amountText}
                  onChange={(e) => {
                    setAmountText(e.target.value);
                    field.onChange(parseEditAmountInput(e.target.value));
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="accountId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Account</FormLabel>
              <Select
                onValueChange={field.onChange}
                value={field.value}
                disabled={accountsLoading || moveTargets.length === 0}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select an account" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {moveTargets.map((account) => (
                    <SelectItem
                      key={account.id}
                      value={account.id}
                    >
                      {account.name} ({account.currency})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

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
                  {...field}
                  value={field.value ?? ''}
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
                value={field.value || NO_CATEGORY}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a category" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>No category</SelectItem>
                  {selectedType &&
                    DEFAULT_CATEGORIES[selectedType]?.map((category) => (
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

        <div className="flex gap-3 pt-4">
          <BackButton
            label="Cancel"
            className="flex-1"
          />
          <Button
            type="submit"
            className="flex-1"
            disabled={isUpdateTransactionPending}
          >
            {isUpdateTransactionPending ? 'Saving...' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Form>
  );
};

export default EditTransactionForm;
