'use client';

import { Button } from '@/components/ui/button';
import { browserCanGoBack } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ComponentProps, ReactNode } from 'react';

type BackButtonProps = ComponentProps<typeof Button> & {
  label?: ReactNode;
  /**
   * Where to go when there is no page to go back to: a form opened straight
   * from outside the app (the home-screen "Add expense" shortcut) has none,
   * and `router.back()` would do nothing.
   */
  fallbackHref?: string;
};

const BackButton = ({
  label,
  fallbackHref = '/dashboard',
  className,
  variant,
  ...props
}: BackButtonProps) => {
  const router = useRouter();

  return (
    <Button
      {...props}
      // Only an arrow needs a name; a visible label ("Cancel") is its own.
      aria-label={label ? undefined : 'Back'}
      variant={variant || 'ghost'}
      className={cn(
        'flex items-center justify-center gap-2 rounded-md p-0',
        // The bare arrow is thumb-sized; a labelled one (Cancel) keeps the
        // height it had, set by its form's row.
        label ? 'h-8 w-auto' : 'size-11',
        className
      )}
      onClick={() =>
        browserCanGoBack() ? router.back() : router.replace(fallbackHref)
      }
    >
      <ArrowLeft className="h-4 w-4" />
      {label}
    </Button>
  );
};

export default BackButton;
