'use client';

import BackButton from '@/components/back-button';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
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
import { currencyOptions } from '@/lib/account-currency';
import {
  accountPath,
  OPENING_BALANCE_ERROR,
  parseOpeningBalance,
} from '@/lib/accounts/account-form';
import { FinancialAccountType } from '@/generated/prisma';
import { useCreateAccount } from '@/hooks/useAccounts';
import { createAccountValidator } from '@/lib/validators/account.validator';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

type FormData = z.infer<typeof createAccountValidator>;

export default function AddAccountForm() {
  const createAccountMutation = useCreateAccount();
  const modal = useInterceptedModal();
  const router = useRouter();
  // The balance as typed; the form holds the parsed number.
  const [balanceText, setBalanceText] = useState('');

  const form = useForm<FormData>({
    resolver: zodResolver(createAccountValidator),
    defaultValues: {
      name: '',
      balance: 0,
      currency: 'EUR',
      type: FinancialAccountType.CASH,
    },
  });

  const onSubmit = (data: FormData) => {
    createAccountMutation.mutate(data, {
      // Saved: close the modal (back to where it opened), or on the full
      // page open the new account. Staying on a blank form looked unsaved.
      onSuccess: (account) => {
        if (modal) modal.onClose();
        else router.push(accountPath(account.id));
      },
    });
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    const balance = parseOpeningBalance(balanceText);
    if (balance === undefined) {
      event.preventDefault();
      // The other fields' errors show too, not only on the next submit.
      await form.trigger();
      form.setError('balance', { message: OPENING_BALANCE_ERROR });
      return;
    }
    form.setValue('balance', balance);
    return form.handleSubmit(onSubmit)(event);
  };

  const isLoading = createAccountMutation.isPending;

  return (
    <Form {...form}>
      <form
        onSubmit={submit}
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
                  disabled={isLoading}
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
                  <SelectTrigger
                    disabled={isLoading}
                    className="w-full"
                  >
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
          <FormField
            control={form.control}
            name="balance"
            render={({ field }) => (
              <FormItem className="grow">
                <FormLabel>Initial Balance</FormLabel>
                <FormControl>
                  {/* Text with a decimal keypad, as the bank check reads it:
                      a type="number" field put 0 back when cleared and
                      turned a leading minus into 0. */}
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    name={field.name}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    value={balanceText}
                    onChange={(e) => {
                      setBalanceText(e.target.value);
                      form.clearErrors('balance');
                    }}
                    disabled={isLoading}
                  />
                </FormControl>
                <FormDescription>A minus for money owed</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="currency"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Currency</FormLabel>
                <Select
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                >
                  <FormControl>
                    <SelectTrigger disabled={isLoading}>
                      <SelectValue placeholder="Currency" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {currencyOptions().map(({ code, label }) => (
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
            )}
          />
        </div>

        <div className="flex gap-3 pt-4">
          <BackButton
            label="Cancel"
            className="flex-1"
            disabled={isLoading}
          />
          <Button
            type="submit"
            className="flex-1"
            disabled={isLoading}
          >
            {isLoading ? 'Creating...' : 'Create Account'}
          </Button>
        </div>
      </form>
    </Form>
  );
}
