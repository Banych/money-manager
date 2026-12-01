import { dayjs } from '@/lib/date';

export type ActivityStatus = 'active' | 'low' | 'inactive';
export type BalanceTrend = 'up' | 'down' | 'stable';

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

/**
 * Get trend icon and color
 */
export function getTrendDisplay(trend?: BalanceTrend) {
  switch (trend) {
    case 'up':
      return { icon: '↗️', color: 'text-green-600', bgColor: 'bg-green-50' };
    case 'down':
      return { icon: '↘️', color: 'text-red-600', bgColor: 'bg-red-50' };
    case 'stable':
    default:
      return { icon: '➡️', color: 'text-gray-600', bgColor: 'bg-gray-50' };
  }
}

/**
 * Get activity status display
 * TODO: refactor it later (we might have separate component for it)
 */
export function getActivityStatusDisplay(status?: ActivityStatus) {
  switch (status) {
    case 'active':
      return {
        label: 'Active',
        variant: 'default' as const,
        className: 'bg-green-100 text-green-800 hover:bg-green-100',
      };
    case 'low':
      return {
        label: 'Low Activity',
        variant: 'secondary' as const,
        className: 'bg-yellow-100 text-yellow-800 hover:bg-yellow-100',
      };
    case 'inactive':
    default:
      return {
        label: 'Inactive',
        variant: 'outline' as const,
        className: 'bg-gray-100 text-gray-600 hover:bg-gray-100',
      };
  }
}
