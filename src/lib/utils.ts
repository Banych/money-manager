import { TransactionType } from '@/generated/prisma';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** The "+" form's title, following its Expense / Income / Transfer toggle. */
export function getTransactionPageTitle(type?: TransactionType | 'TRANSFER') {
  switch (type) {
    case 'TRANSFER':
      return 'Move money';
    case TransactionType.INCOME:
      return 'New income';
    case TransactionType.EXPENSE:
      return 'New expense';
    default:
      return 'New entry';
  }
}
