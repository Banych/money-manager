import { Archivo } from 'next/font/google';

// Defined once and shared by the root layout and the root error screen
// (`src/app/global-error.tsx`), which replaces the layout's <html> and so
// needs the font variable on its own.
export const archivo = Archivo({
  variable: '--font-archivo',
  subsets: ['latin', 'latin-ext'],
  axes: ['wdth'],
  // Before Archivo arrives the text is drawn in "Archivo Fallback", which
  // is local("Arial"): phones without Arial (Android) then fell through to
  // the browser's default serif. A generic sans-serif ends the list.
  fallback: ['system-ui', 'sans-serif'],
});
