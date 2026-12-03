import { APP_ICON_BACKGROUND } from '@/lib/app-icon';

/**
 * The app's icon as an element for `next/og`'s ImageResponse: the sign-in
 * page's wallet, white on its blue, full-bleed so it also works as a
 * maskable icon (the glyph, half the icon wide, stays inside the safe zone:
 * a centred circle 80% of the icon wide).
 */
export function AppIcon({ size }: { size: number }) {
  const glyph = Math.round(size * 0.5);
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: APP_ICON_BACKGROUND,
      }}
    >
      <svg
        width={glyph}
        height={glyph}
        viewBox="0 0 24 24"
        fill="none"
        stroke="white"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
        <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
      </svg>
    </div>
  );
}
