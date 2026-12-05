import type {
  FinancialAccountType,
  QuantityUnit,
  TransactionType,
} from '@/generated/prisma';

/**
 * What `yarn seed:nonprod` keeps in `nonprod` for checks. "(seed)" in a
 * name keeps seed rows apart from anything typed there by hand; ids and
 * `clientId`s are fixed so a re-run finds its own rows.
 */

export interface SeedAccount {
  id: string;
  name: string;
  currency: string;
  type: FinancialAccountType;
  openingBalance: string;
}

export const SEED_ACCOUNTS: SeedAccount[] = [
  {
    id: 'seed-account-cash',
    name: 'Cash (seed)',
    currency: 'EUR',
    type: 'CASH',
    openingBalance: '150',
  },
  {
    id: 'seed-account-bank',
    name: 'Bank (seed)',
    currency: 'EUR',
    type: 'BANK_ACCOUNT',
    openingBalance: '2400',
  },
  {
    id: 'seed-account-pln',
    name: 'Savings (seed)',
    currency: 'PLN',
    type: 'BANK_ACCOUNT',
    openingBalance: '5000',
  },
];

export interface SeedTransaction {
  id: string;
  accountId: string;
  /** Days before the run, at 12:00 UTC: this month and the last both get rows. */
  daysAgo: number;
  type: TransactionType;
  amount: string;
  category: string;
  description: string;
  /** Logged by the partner when the household has one. */
  byPartner?: boolean;
}

const CASH = 'seed-account-cash';
const BANK = 'seed-account-bank';
const PLN = 'seed-account-pln';

export const SEED_TRANSACTIONS: SeedTransaction[] = [
  {
    id: 'seed-tx-01',
    accountId: CASH,
    daysAgo: 0,
    type: 'EXPENSE',
    amount: '23.40',
    category: 'Food & Groceries',
    description: 'Market (seed)',
  },
  {
    id: 'seed-tx-02',
    accountId: BANK,
    daysAgo: 1,
    type: 'EXPENSE',
    amount: '64.15',
    category: 'Food & Groceries',
    description: 'Supermarket (seed)',
    byPartner: true,
  },
  {
    id: 'seed-tx-03',
    accountId: BANK,
    daysAgo: 3,
    type: 'EXPENSE',
    amount: '120.00',
    category: 'Bills & Utilities',
    description: 'Electricity (seed)',
  },
  {
    id: 'seed-tx-04',
    accountId: CASH,
    daysAgo: 6,
    type: 'EXPENSE',
    amount: '2.80',
    category: 'Transportation',
    description: 'Bus ticket (seed)',
    byPartner: true,
  },
  {
    id: 'seed-tx-05',
    accountId: BANK,
    daysAgo: 10,
    type: 'EXPENSE',
    amount: '45.00',
    category: 'Entertainment',
    description: 'Cinema (seed)',
  },
  {
    id: 'seed-tx-06',
    accountId: PLN,
    daysAgo: 15,
    type: 'INCOME',
    amount: '300.00',
    category: 'Gift',
    description: 'Birthday gift (seed)',
  },
  {
    id: 'seed-tx-07',
    accountId: PLN,
    daysAgo: 21,
    type: 'EXPENSE',
    amount: '89.99',
    category: 'Shopping',
    description: 'Shoes (seed)',
    byPartner: true,
  },
  {
    id: 'seed-tx-08',
    accountId: BANK,
    daysAgo: 28,
    type: 'INCOME',
    amount: '2500.00',
    category: 'Salary',
    description: 'Salary (seed)',
  },
  {
    id: 'seed-tx-09',
    accountId: BANK,
    daysAgo: 35,
    type: 'EXPENSE',
    amount: '38.20',
    category: 'Healthcare',
    description: 'Pharmacy (seed)',
  },
  {
    id: 'seed-tx-10',
    accountId: CASH,
    daysAgo: 42,
    type: 'EXPENSE',
    amount: '17.60',
    category: 'Food & Groceries',
    description: 'Bakery (seed)',
  },
  {
    id: 'seed-tx-11',
    accountId: BANK,
    daysAgo: 49,
    type: 'EXPENSE',
    amount: '120.00',
    category: 'Bills & Utilities',
    description: 'Electricity (seed)',
  },
  {
    id: 'seed-tx-12',
    accountId: BANK,
    daysAgo: 56,
    type: 'INCOME',
    amount: '2500.00',
    category: 'Salary',
    description: 'Salary (seed)',
  },
];

/** Kinds by name, with a category by the shopping migration's names. */
export const SEED_KINDS: { name: string; category: string }[] = [
  { name: 'Chicken wings', category: 'Meat & fish' },
  { name: 'Coconut milk', category: 'Pantry' },
  { name: 'Rice', category: 'Pantry' },
  { name: 'Pasta', category: 'Pantry' },
  { name: 'Oil', category: 'Pantry' },
  { name: 'Onions', category: 'Fruit & veg' },
  { name: 'Garlic', category: 'Fruit & veg' },
  { name: 'Tomatoes', category: 'Fruit & veg' },
  { name: 'Apples', category: 'Fruit & veg' },
  { name: 'Milk', category: 'Dairy & eggs' },
  { name: 'Parmesan', category: 'Dairy & eggs' },
  { name: 'Bread', category: 'Bakery' },
];

export interface SeedListItem {
  /** The row's `clientId` is `seed:<key>`. */
  key: string;
  kind: string;
  quantity?: string;
  unit?: QuantityUnit;
  tickedBy?: 'author' | 'partner';
}

export const SEED_LIST_ITEMS: SeedListItem[] = [
  { key: 'milk', kind: 'Milk', quantity: '2', unit: 'L' },
  { key: 'bread', kind: 'Bread', quantity: '1', unit: 'PCS' },
  { key: 'apples', kind: 'Apples', quantity: '1', unit: 'KG' },
  { key: 'garlic', kind: 'Garlic' },
  {
    key: 'tomatoes',
    kind: 'Tomatoes',
    quantity: '0.5',
    unit: 'KG',
    tickedBy: 'author',
  },
  {
    key: 'onions',
    kind: 'Onions',
    quantity: '1',
    unit: 'KG',
    tickedBy: 'partner',
  },
];

export interface SeedRecipe {
  name: string;
  servings: number;
  method: string | null;
  ingredients: {
    kind: string;
    quantity?: number;
    unit?: QuantityUnit;
    note?: string;
  }[];
}

export const SEED_RECIPES: SeedRecipe[] = [
  {
    name: 'Chicken curry (seed)',
    servings: 2,
    method:
      'Fry the onions in the oil, add the wings and brown them.\nPour in the coconut milk and simmer for 25 minutes; serve with the rice.',
    ingredients: [
      { kind: 'Chicken wings', quantity: 0.5, unit: 'KG' },
      { kind: 'Coconut milk', quantity: 1, unit: 'PCS' },
      { kind: 'Onions', quantity: 1, unit: 'PCS', note: 'finely chopped' },
      { kind: 'Oil', note: 'for frying' },
      { kind: 'Rice', quantity: 0.25, unit: 'KG' },
    ],
  },
  {
    name: 'Tomato pasta (seed)',
    servings: 4,
    method: null,
    ingredients: [
      { kind: 'Pasta', quantity: 0.5, unit: 'KG' },
      { kind: 'Tomatoes', quantity: 0.8, unit: 'KG' },
      { kind: 'Garlic', quantity: 2, unit: 'PCS' },
      { kind: 'Parmesan', quantity: 100, unit: 'G' },
      { kind: 'Oil' },
    ],
  },
];
