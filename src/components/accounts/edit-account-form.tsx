'use client';

import BackButton from '@/components/back-button';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useInterceptedModal } from '@/components/ui/intercepted-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { accountTypeLabels } from '@/constants/accounts';
import { currencyOptions, isCurrencyLocked } from '@/lib/account-currency';
import { accountPath, editAccountBody } from '@/lib/accounts/account-form';
import { formatMoney } from '@/lib/format-money';
import { useUpdateAccount } from '@/hooks/useAccounts';
import {
  editAccountFormValidator,
  UpdateAccountData,
} from '@/lib/validators/account.validator';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { FC } from 'react';
import { useForm } from 'react-hook-form';
import type { FinancialAccountJson } from '@/lib/money';

type EditAccountFormProps = {
  initialAccount: FinancialAccountJson;
  /** Read at render; the server refuses a change if this went stale. */
  hasEntries: boolean;
};

const EditAccountForm: FC<EditAccountFormProps> = ({
  initialAccount,
  hasEntries,
}) => {
  const currencies = currencyOptions(initialAccount.currency);
  const currencyLocked = isCurrencyLocked(hasEntries);
  const { mutate: updateAccount, isPending: isUpdateAccountPending } =
    useUpdateAccount();
  const modal = useInterceptedModal();

  const form = useForm<UpdateAccountData>({
    // Renaming a cash account that entries took below zero stays possible.
    resolver: zodResolver(
      editAccountFormValidator({
        balance: initialAccount.balance,
        type: initialAccount.type,
      })
    ),
    defaultValues: {
      id: initialAccount.id,
      name: initialAccount.name,
      currency: initialAccount.currency,
      type: initialAccount.type,
    },
    mode: 'onBlur',
  });

  const onSubmit = (data: UpdateAccountData) => {
    updateAccount(editAccountBody(data), {
      onSuccess: () => {
        modal?.onClose();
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
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Account Name</FormLabel>
              <FormControl>
                <Input
                  placeholder="e.g., Main Wallet, Chase Checking"
                  {...field}
                  disabled={isUpdateAccountPending}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="type"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Account Type</FormLabel>
              <Select
                onValueChange={field.onChange}
                defaultValue={field.value}
              >
                <FormControl>
                  <SelectTrigger disabled={isUpdateAccountPending}>
                    <SelectValue placeholder="Select account type" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {Object.entries(accountTypeLabels).map(([value, label]) => (
                    <SelectItem
                      key={value}
                      value={value}
                    >
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex items-center gap-4">
          {/* Shown, not edited here: the bank check corrects it. */}
          <div className="grow space-y-2">
            <p className="text-sm font-medium">Balance</p>
            <p className="flex h-9 items-center text-sm font-medium">
              {formatMoney(initialAccount.balance, initialAccount.currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              Off from the bank? Correct it with &ldquo;Matches bank?&rdquo; in
              the account&rsquo;s bank check: it asks first and keeps a record.
            </p>
            {/* The modal opens only from the account page, so closing it
                lands on the bank check. */}
            {modal ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => modal.onClose()}
              >
                Back to the bank check
              </Button>
            ) : (
              <Button
                asChild
                variant="outline"
                className="min-h-11"
              >
                <Link href={`${accountPath(initialAccount.id)}#bank-check`}>
                  Go to the bank check
                </Link>
              </Button>
            )}
          </div>

          <FormField
            control={form.control}
            name="currency"
            render={({ field }) =>
              currencyLocked ? (
                // Fixed once there are entries: a change would relabel every
                // past amount. The value is still sent, unchanged.
                <FormItem>
                  <FormLabel>Currency</FormLabel>
                  <p className="flex h-9 items-center text-sm font-medium">
                    {currencies.find((c) => c.code === field.value)?.label ??
                      field.value}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Fixed once the account has entries
                  </p>
                </FormItem>
              ) : (
                <FormItem>
                  <FormLabel>Currency</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger disabled={isUpdateAccountPending}>
                        <SelectValue placeholder="Currency" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {currencies.map(({ code, label }) => (
                        <SelectItem
                          key={code}
                          value={code}
                        >
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )
            }
          />
        </div>

        <div className="flex gap-3 pt-4">
          <BackButton
            label="Cancel"
            className="flex-1"
          />
          <Button
            type="submit"
            className="flex-1"
            disabled={isUpdateAccountPending}
          >
            {isUpdateAccountPending ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </Form>
  );
};

export default EditAccountForm;
