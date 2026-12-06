import { cn } from '@/lib/utils';

/**
 * A page's title in the redesign's condensed heading: every shopping page
 * and the Accounts list. Callers add margins (and `sr-only`) through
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
        'text-foreground text-3xl font-extrabold break-words [font-stretch:75%]',
        className
      )}
    >
      {children}
    </h1>
  );
}
