import { APP_ICON_BACKGROUND } from '@/lib/app-icon';
import type { MetadataRoute } from 'next';

/**
 * Makes the app installable from Chrome on Android (and gives iOS its name
 * and start page). Opens on the dashboard without browser chrome; a
 * signed-out start is sent on to the landing page by the dashboard itself.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // Pins the app's identity: without it Chrome derives it from start_url,
    // and changing start_url would make an installed app a different one.
    id: '/dashboard',
    name: 'Money Manager',
    short_name: 'Money',
    description: 'Shared household money: accounts, expenses and income',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#F4F5F7',
    theme_color: APP_ICON_BACKGROUND,
    icons: [
      { src: '/icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icon/512',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
