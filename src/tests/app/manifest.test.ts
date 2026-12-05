import manifest from '@/app/manifest';
import { APP_ICON_SIZES } from '@/lib/app-icon';
import { describe, expect, it } from 'vitest';

describe('web app manifest', () => {
  it('opens the dashboard standalone', () => {
    const result = manifest();
    expect(result.start_url).toBe('/dashboard');
    expect(result.id).toBe('/dashboard');
    expect(result.display).toBe('standalone');
    expect(result.name).toBe('Money Manager');
  });

  it("uses the redesign's cobalt and ground colours", () => {
    const result = manifest();
    expect(result.theme_color).toBe('#1F3BD9');
    expect(result.background_color).toBe('#F4F5F7');
  });

  it('lists the 192 and 512 icons Chrome needs to install, each one served', () => {
    // src/app/icon.tsx serves one PNG per size (a JSX file Vitest can't load).
    const served = APP_ICON_SIZES.map((size) => `/icon/${size}`);
    const icons = manifest().icons ?? [];
    for (const size of ['192x192', '512x512']) {
      expect(icons.some((icon) => icon.sizes === size)).toBe(true);
    }
    for (const icon of icons) {
      expect(served).toContain(icon.src);
    }
    expect(icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  });
});
