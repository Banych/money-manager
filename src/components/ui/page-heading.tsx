import { cn } from '@/lib/utils';

/**
 * A page's title in the redesign's condensed heading: every shopping page
 * page, the Accounts list and Spending. Callers add margins (and `sr-only`) through
 * `className`; long titles wrap rather than widen the page.
 */
export default function PageHeading({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h1
      className={cn(
        'text-3xl font-display break-words text-foreground',
        className
      )}
    >
      {children}
    </h1>
  );
}
