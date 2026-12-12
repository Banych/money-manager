'use client';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { withDay, withTime } from '@/lib/date-time-pick';
import { localDay, wallTime } from '@/lib/time-zone';
import { cn } from '@/lib/utils';
import { CalendarIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

interface DateTimePickerProps {
  value?: Date;
  onChange?: (date: Date | undefined) => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /**
   * The minimum date that can be selected
   */
  minDate?: Date;
  /**
   * The maximum date that can be selected
   */
  maxDate?: Date;
  /**
   * The zone the day and time are shown and set in: the request's, so the
   * server and the browser render the same value. The browser's own zone
   * when not given.
   */
  timeZone?: string;
  /** The time input's accessible name, where two pickers share a screen. */
  timeLabel?: string;
}

/**
 * The day from a calendar, the time from the phone's own time input (issue
 * 218: the old hour strip ran 23 to 0 and its buttons were 36 px).
 */
export function DateTimePicker({
  value,
  onChange,
  onBlur,
  placeholder = 'Pick a day',
  disabled = false,
  className,
  minDate,
  maxDate,
  timeZone,
  timeLabel = 'Time',
}: DateTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  const hiddenDates = [
    ...(minDate ? [{ before: minDate }] : []),
    ...(maxDate ? [{ after: maxDate }] : []),
  ];

  const handleDateSelect = (selectedDate: Date | undefined) => {
    onChange?.(
      selectedDate
        ? withDay(selectedDate, value, zone, { minDate, maxDate })
        : undefined
    );
    setIsOpen(false);
    onBlur?.();
  };

  const handleTimeChange = (raw: string) => {
    // Refused (cleared, impossible or out of limits): the controlled input
    // goes back to the current value.
    const next = withTime(value ?? new Date(), raw, zone, { minDate, maxDate });
    if (next) onChange?.(next);
  };

  const handleIsOpenChange = (open: boolean) => {
    if (!disabled) {
      setIsOpen(open);
    }
    if (!open && onBlur) {
      onBlur();
    }
  };

  useEffect(() => {
    // Close popover if disabled state changes
    if (disabled && isOpen) {
      setIsOpen(false);
    }
  }, [disabled, isOpen]);

  return (
    <div className={cn('flex gap-2', className)}>
      <Popover
        open={isOpen}
        onOpenChange={handleIsOpenChange}
        modal={isOpen}
      >
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            disabled={disabled}
            className={cn(
              'h-11 min-w-0 flex-1 justify-start text-left font-normal',
              !value && 'text-muted-foreground'
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {value ? localDay(value, zone) : <span>{placeholder}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="z-[100] w-auto p-0"
          onOpenAutoFocus={(event) => {
            // Prevent the popover from automatically focusing when it opens
            // This prevents focus conflicts with the parent dialog
            event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            // Prevent the popover from trying to restore focus when it closes
            // Let the parent dialog handle focus restoration
            event.preventDefault();
          }}
        >
          <Calendar
            mode="single"
            selected={value}
            onSelect={handleDateSelect}
            disabled={disabled}
            hidden={hiddenDates.length > 0 ? hiddenDates : undefined}
          />
        </PopoverContent>
      </Popover>
      <Input
        type="time"
        aria-label={timeLabel}
        className="h-11 w-36 shrink-0"
        value={value ? wallTime(value, zone) : ''}
        onChange={(event) => handleTimeChange(event.target.value)}
        onBlur={onBlur}
        disabled={disabled}
      />
    </div>
  );
}
