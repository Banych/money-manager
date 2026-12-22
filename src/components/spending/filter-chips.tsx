'use client';

import { DateTimePicker } from '@/components/ui/date-time-picker';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import type { TransactionType } from '@/generated/prisma';
import {
  activeChips,
  pickCategory,
  pickNoCategory,
  pickType,
  type ChipKey,
  type SpendingFilters,
} from '@/lib/spending';
import { cn } from '@/lib/utils';
import { Search, X } from 'lucide-react';
import { useState } from 'react';

const chip =
  'inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-4 text-sm font-medium';
const chipOn = 'bg-foreground text-background border-foreground';
const chipOff = 'bg-card text-foreground border-border';

/** The picker's "No category" item; never a `type:category` value. */
const NO_CATEGORY = '__none__';

const TYPES: { value: TransactionType | undefined; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: 'EXPENSE', label: 'Expenses' },
  { value: 'INCOME', label: 'Income' },
];

/** The Spending list's filters as chips, with the search box above them. */
export default function FilterChips({
  filters,
  onChange,
  searchText,
  onSearchText,
  onRemove,
  timeZone,
}: {
  /** The filters in force, search included. */
  filters: SpendingFilters;
  onChange: (filters: SpendingFilters) => void;
  searchText: string;
  onSearchText: (text: string) => void;
  onRemove: (key: ChipKey) => void;
  timeZone: string;
}) {
  const [showDates, setShowDates] = useState(false);
  const types = filters.type
    ? [filters.type]
    : (Object.keys(DEFAULT_CATEGORIES) as TransactionType[]);
  const removable = activeChips(filters, timeZone);

  return (
    <div className="space-y-3">
      <label className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
        <Search
          aria-hidden
          className="size-4 text-muted-foreground"
        />
        <span className="sr-only">Search descriptions</span>
        <Input
          type="search"
          placeholder="Search"
          value={searchText}
          onChange={(e) => onSearchText(e.target.value)}
          className="h-10 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 dark:bg-transparent"
        />
      </label>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {TYPES.map(({ value, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={filters.type === value}
            onClick={() => onChange(pickType(filters, value))}
            className={cn(chip, filters.type === value ? chipOn : chipOff)}
          >
            {label}
          </button>
        ))}

        <Select
          value={
            filters.uncategorized
              ? NO_CATEGORY
              : filters.category
                ? `${filters.type ?? types.find((t) => DEFAULT_CATEGORIES[t].includes(filters.category!))}:${filters.category}`
                : ''
          }
          onValueChange={(value) => {
            if (value === NO_CATEGORY) {
              onChange(pickNoCategory(filters));
              return;
            }
            const at = value.indexOf(':');
            const type = value.slice(0, at) as TransactionType;
            onChange(pickCategory({ ...filters, type }, value.slice(at + 1)));
          }}
        >
          <SelectTrigger
            aria-label="Category"
            className={cn(chip, chipOff, 'h-auto w-auto py-0 shadow-none')}
          >
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            {types.map((type) => (
              <SelectGroup key={type}>
                <SelectLabel>
                  {type === 'EXPENSE' ? 'Expenses' : 'Income'}
                </SelectLabel>
                {DEFAULT_CATEGORIES[type].map((category) => (
                  <SelectItem
                    key={category}
                    value={`${type}:${category}`}
                  >
                    {category}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
            <SelectGroup>
              <SelectItem value={NO_CATEGORY}>No category</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>

        <button
          type="button"
          aria-expanded={showDates}
          onClick={() => setShowDates(!showDates)}
          className={cn(chip, showDates ? chipOn : chipOff)}
        >
          Dates
        </button>
      </div>

      {showDates && (
        <div className="grid gap-3 rounded-2xl bg-card p-4 sm:grid-cols-2">
          <div>
            <span className="mb-1 block text-sm font-medium">From</span>
            <DateTimePicker
              value={filters.from}
              onChange={(from) => onChange({ ...filters, from })}
              maxDate={filters.to}
              timeZone={timeZone}
              timeLabel="From time"
            />
          </div>
          <div>
            <span className="mb-1 block text-sm font-medium">To</span>
            <DateTimePicker
              value={filters.to}
              onChange={(to) => onChange({ ...filters, to })}
              minDate={filters.from}
              timeZone={timeZone}
              timeLabel="To time"
            />
          </div>
        </div>
      )}

      {removable.length > 0 && (
        <ul
          aria-label="Filters in use"
          className="flex flex-wrap gap-2"
        >
          {removable.map(({ key, label }) => (
            <li key={key}>
              <button
                type="button"
                onClick={() => onRemove(key)}
                aria-label={`Remove filter: ${label}`}
                className={cn(chip, chipOn, 'pr-3')}
              >
                {label}
                <X
                  aria-hidden
                  className="size-4"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
