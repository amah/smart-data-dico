/**
 * Outlines that a style or a stereotype's notation can name, as `shape` (drawn
 * instead of the UML box) or `icon` (drawn small in its corner). Projects and
 * profiles add their own, as SVG path data. See docs/element-style.md.
 */
export interface DiagramShape {
  name: string;
  label?: string;
  /** The `d` of an SVG path. */
  path: string;
  /** What `path` is drawn on; `0 0 100 100` when omitted. */
  viewBox?: string;
}

export type ShapesByName = ReadonlyMap<string, DiagramShape>;

/** UML's own symbols, and the three of its analysis classes. */
export const UML_SHAPES: DiagramShape[] = [
  { name: 'actor', label: 'Actor', path: 'M38 16a12 12 0 1 0 24 0a12 12 0 1 0 -24 0 M50 28V62 M24 40H76 M50 62L28 96 M50 62L72 96' },
  { name: 'boundary', label: 'Boundary', path: 'M28 50a32 32 0 1 0 64 0a32 32 0 1 0 -64 0 M8 24V76 M8 50H28' },
  { name: 'control', label: 'Control', path: 'M18 56a32 32 0 1 0 64 0a32 32 0 1 0 -64 0 M60 12L48 24L60 36' },
  { name: 'entity', label: 'Entity', path: 'M18 50a32 32 0 1 0 64 0a32 32 0 1 0 -64 0 M18 82H82' },
  { name: 'component', label: 'Component', path: 'M20 10H95V90H20Z M5 26H35V42H5Z M5 58H35V74H5Z' },
  { name: 'node', label: 'Node', path: 'M5 25H75V95H5Z M5 25L25 5H95L75 25Z M75 25L95 5V75L75 95Z' },
  { name: 'artifact', label: 'Artifact', path: 'M15 5H65L85 25V95H15Z M65 5V25H85' },
  { name: 'note', label: 'Note', path: 'M5 15H75L95 35V85H5Z M75 15V35H95' },
  { name: 'folder', label: 'Package', path: 'M5 15H45V30H95V88H5Z' },
  { name: 'database', label: 'Database', path: 'M10 20V80a40 12 0 0 0 80 0V20 M10 20a40 12 0 1 0 80 0a40 12 0 1 0 -80 0' },
];

/** Outlines Cytoscape draws itself, around the text. */
export const PLAIN_SHAPES = ['round-rectangle', 'cut-rectangle', 'ellipse', 'hexagon', 'octagon', 'diamond', 'barrel', 'tag', 'rhomboid'];

/** A project's own shapes hide UML's with the same name. */
export const shapesByName = (own: DiagramShape[] = []): ShapesByName => new Map([...UML_SHAPES, ...own].map((s) => [s.name, s]));

export interface ShapeInk { fill: string; stroke: string; strokeWidth: number; dash?: string }

const viewBoxOf = (shape: DiagramShape): string => shape.viewBox ?? '0 0 100 100';

/** Width divided by height. */
export function aspectOf(shape: DiagramShape): number {
  const [, , w, h] = viewBoxOf(shape).trim().split(/[\s,]+/).map(Number);
  return w > 0 && h > 0 ? w / h : 1;
}

export const escapeXml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);

/** An `<svg>` of the shape, to nest in another one or to use as an image. */
export function shapeSvg(shape: DiagramShape, ink: ShapeInk, box: { x?: number; y?: number; width: number; height: number }): string {
  const attrs = Object.entries({ x: box.x ?? 0, y: box.y ?? 0, width: box.width, height: box.height, viewBox: viewBoxOf(shape) })
    .map(([k, v]) => `${k}="${escapeXml(String(v))}"`).join(' ');
  const dash = ink.dash ? ` stroke-dasharray="${ink.dash}"` : '';
  // Overflow: half of the stroke can fall outside the view box.
  return `<svg xmlns="http://www.w3.org/2000/svg" overflow="visible" ${attrs}><path d="${escapeXml(shape.path)}" fill="${escapeXml(ink.fill)}" stroke="${escapeXml(ink.stroke)}" stroke-width="${ink.strokeWidth}" stroke-linejoin="round" vector-effect="non-scaling-stroke"${dash}/></svg>`;
}

/** Half a character, which a name can hold, can't be encoded. */
export const svgImage = (svg: string): string => `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\p{Surrogate}/gu, '\uFFFD'))}`;
