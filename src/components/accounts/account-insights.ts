import { dayjs } from '@/lib/date';

/**
 * Format last activity for display
 */
export function formatLastActivity(date: Date): string {
  const d = dayjs(date);
  if (!d.isValid()) return 'No recent activity';
  const diffDays = dayjs().diff(d, 'day');
  if (diffDays === 0) return 'Used today';
  if (diffDays === 1) return 'Used yesterday';
  if (diffDays < 7) return `Used ${diffDays} days ago`;
  if (diffDays < 30) return `Used ${Math.ceil(diffDays / 7)} weeks ago`;
  return 'No recent activity';
}
