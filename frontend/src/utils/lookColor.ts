import { lookRoot } from '../look';

/** Cytoscape needs hex. DaisyUI keeps only the numbers of a color ("212 18% 14%"), for hsl or oklch. */
function cssColorToHex(color: string): string | null {
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return null;
    // Reset to a known value to detect failures
    ctx.fillStyle = '#123456';
    ctx.fillStyle = color;
    if (ctx.fillStyle !== '#123456') return ctx.fillStyle;
    return null;
  } catch {
    return null;
  }
}

/** The value of a color variable now, for a canvas. Gray where there are no styles, as in tests. */
export function resolveColor(cssVar: string, fallback = 'gray'): string {
  const val = getComputedStyle(lookRoot()).getPropertyValue(cssVar).trim();
  if (!val) return fallback;

  return cssColorToHex(val) ?? cssColorToHex(`hsl(${val})`) ?? cssColorToHex(`oklch(${val})`) ?? fallback;
}
