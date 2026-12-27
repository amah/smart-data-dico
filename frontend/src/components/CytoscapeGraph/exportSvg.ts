import type { Core } from 'cytoscape';

/**
 * The diagram as an SVG document. The export library turns the drawings behind
 * the nodes into bitmaps; they are SVG themselves, so put them back.
 */
export function exportSvg(cy: Core & { svg?: (opts?: { full?: boolean; bg?: string }) => string }): string | undefined {
  if (typeof cy.svg !== 'function') return undefined;
  const drawings = new Map<string, string>();
  cy.nodes().forEach((node) => {
    const image = String(node.style('background-image') ?? '');
    if (!image.startsWith('data:image/svg+xml')) return;
    const { x, y } = node.position();
    drawings.set(at(x - node.width() / 2, y - node.height() / 2), image);
  });
  return cy.svg({ full: true, bg: 'white' }).replace(
    /(<image\b[^>]*?transform="translate\((-?[\d.e-]+),\s*(-?[\d.e-]+)\)"[^>]*?xlink:href=")[^"]*"/g,
    (whole, before: string, x: string, y: string) => {
      const drawing = drawings.get(at(Number(x), Number(y)));
      return drawing ? `${before}${drawing.replace(/'/g, '%27')}"` : whole;
    },
  );
}

const at = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
