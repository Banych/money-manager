/**
 * A shopping section's heading: the aisle's colour dot beside its name (the
 * dot never stands alone), and the count when given. Shared by the list and
 * Prices.
 */
export default function AisleHeading({
  id,
  label,
  color,
  count,
}: {
  id: string;
  label: string;
  color: string;
  count?: number;
}) {
  return (
    <h2
      id={id}
      className="mb-2 flex items-center gap-2 text-sm font-bold"
    >
      <span
        aria-hidden
        className="h-2.5 w-2.5 shrink-0 rounded-sm"
        style={{ background: color }}
      />
      <span className="flex-1">{label}</span>
      {count !== undefined && (
        <span className="font-medium text-muted-foreground">{count}</span>
      )}
    </h2>
  );
}
