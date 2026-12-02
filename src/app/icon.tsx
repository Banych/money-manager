import { APP_ICON_SIZES } from '@/lib/app-icon';
import { AppIcon } from '@/lib/app-icon-image';
import { ImageResponse } from 'next/og';

// The home-screen and manifest icons, rendered once at build time:
// /icon/192 and /icon/512 (src/app/manifest.ts lists them).
export function generateImageMetadata() {
  return APP_ICON_SIZES.map((size) => ({
    id: String(size),
    size: { width: size, height: size },
    contentType: 'image/png',
  }));
}

export default async function Icon({ id }: { id: Promise<string> | string }) {
  const size = Number(await id);
  return new ImageResponse(<AppIcon size={size} />, {
    width: size,
    height: size,
  });
}
