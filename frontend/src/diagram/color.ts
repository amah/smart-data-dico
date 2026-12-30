/** Colors for a canvas, which knows no CSS variables. */

let context: CanvasRenderingContext2D | null | undefined;

/** DaisyUI keeps only the numbers of a color ("212 18% 14%"), for hsl or oklch. */
function asHex(color: string): string | null {
  try {
    context ??= document.createElement('canvas').getContext('2d');
    if (!context) return null;
    // A known value first, to see whether it was understood.
    context.fillStyle = '#123456';
    context.fillStyle = color;
    return context.fillStyle !== '#123456' ? context.fillStyle : null;
  } catch {
    return null;
  }
}

/** The value of a color variable at this place in the page. Gray where there are no styles, as in tests. */
export function colorOf(name: string, element: Element, fallback = 'gray'): string {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  if (!value) return fallback;
  return asHex(value) ?? asHex(`hsl(${value})`) ?? asHex(`oklch(${value})`) ?? fallback;
}

/** `var(--name)` or `var(--name, other)` as a color; anything else as it is. */
export function resolved(color: string, element: Element): string {
  const [, name, other] = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(color) ?? [];
  if (!name) return color;
  return colorOf(name, element, other === undefined ? undefined : resolved(other.trim(), element));
}
