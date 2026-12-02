import { AppIcon } from '@/lib/app-icon-image';
import { ImageResponse } from 'next/og';

// iOS's home-screen icon (apple-touch-icon); iOS ignores the manifest's.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(<AppIcon size={size.width} />, size);
}
