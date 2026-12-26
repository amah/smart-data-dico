/**
 * How a classifier is drawn: UML's rectangle with a compartment for the name, one
 * for attributes and one for operations, unless its style names another shape.
 *
 * Cytoscape gives a node a single text, which is the name. The compartments and
 * the shapes are an image behind it.
 */
import type { UmlLiteral, UmlOperation, UmlProperty } from '../../types/uml';
import { PLAIN_SHAPES, aspectOf, escapeXml, shapeSvg, svgImage, type ShapesByName } from '../../utils/diagramShapes';
import { operationText, typeText, type TableConstraint } from '../../utils/umlElement';
import type { DetailMode } from './CytoscapeGraph.types';
import { buildNodeInfo } from './nodeInfo';

/** More rows than this end with a count, as UML allows. The details panel has them all. */
const MAX_ROWS = 8;
/** With more classifiers than this, boxes start with only the name, whatever was chosen before. */
export const MAX_DETAILED = 60;

const FONT = 'ui-sans-serif, system-ui, sans-serif';
const LINE = 17; // of the name, at 13 px
const ROW = 15; // of an attribute, at 11 px
const ICON = 18;
const PADDING = 8;

interface Members {
  attributes?: UmlProperty[];
  operations?: UmlOperation[];
  literals?: UmlLiteral[];
  constraints?: TableConstraint[];
}

const capped = (rows: string[]): string[] =>
  rows.length > MAX_ROWS ? [...rows.slice(0, MAX_ROWS - 1), `… ${rows.length - MAX_ROWS + 1} more`] : rows;

const withFlags = (text: string, flags: string[]) => (flags.length > 0 ? `${text} {${flags.join(', ')}}` : text);

/** The rows of each compartment under the name, as UML writes them. */
export function compartments(mode: DetailMode, { attributes = [], operations = [], literals = [], constraints }: Members): string[][] {
  const typed = (name: string, type: string) => (type ? `${name}: ${type}` : name);
  if (mode === 'physical') {
    const info = buildNodeInfo('physical', attributes, constraints);
    return [info.mode === 'physical' ? capped(info.columns.map((c) => withFlags(typed(c.name, c.dbType), c.flags))) : []];
  }
  const signs = { public: '+ ', private: '- ' };
  return [
    ...(literals.length > 0 ? [capped(literals.map((l) => l.name))] : []),
    ...(literals.length > 0 && attributes.length === 0 ? [] : [capped(attributes.map((a) => withFlags(typed(a.name ?? '', typeText(a)), a.isID ? ['id'] : [])))]),
    ...(operations.length > 0 ? [capped(operations.map((o) => `${signs[o.visibility ?? 'public']}${operationText(o)}`))] : []),
  ];
}

export interface BoxColors { text: string; line: string; background: string }

/** What the node's style says, with its colours resolved. */
export interface BoxStyle {
  shape?: string;
  icon?: string;
  fill?: string;
  border?: string;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted';
}

export interface Box {
  width: number;
  height: number;
  /** Outline Cytoscape draws; none when the image is the whole symbol. */
  shape: string;
  symbol: boolean;
  image?: string;
  /** Where the name goes, and how far it moves from there. */
  valign: 'top' | 'center' | 'bottom';
  marginY: number;
}

const DASH = { solid: undefined, dashed: '6 4', dotted: '1.5 3' };

export function umlBox(label: string, rows: string[][] | undefined, style: BoxStyle, shapes: ShapesByName, colors: BoxColors): Box {
  const lines = label.split('\n');
  const own = style.shape ? shapes.get(style.shape) : undefined;
  if (own) {
    const height = 64;
    const width = Math.round(Math.min(160, height * aspectOf(own)));
    const image = shapeSvg(own, {
      fill: style.fill ?? colors.background, stroke: style.border ?? colors.line, strokeWidth: style.borderWidth ?? 1.5, dash: DASH[style.borderStyle ?? 'solid'],
    }, { x: 4, y: 4, width: width - 8, height: height - 8 });
    return { width, height, shape: 'rectangle', symbol: true, valign: 'bottom', marginY: 4, image: svgImage(frame(width, height, image)) };
  }

  const plain = style.shape && PLAIN_SHAPES.includes(style.shape) ? style.shape : 'rectangle';
  const icon = style.icon ? shapes.get(style.icon) : undefined;
  const nameWidth = Math.max(...lines.map((l) => l.length)) * 7.6 + 2 * PADDING + (icon ? 2 * ICON : 0);
  const nameHeight = lines.length * LINE + 2 * PADDING;
  // Rows only fit in a box with straight sides.
  const shown = plain.endsWith('rectangle') ? rows : undefined;
  const longest = Math.max(0, ...(shown ?? []).flat().map((r) => r.length));
  const width = Math.round(Math.min(360, Math.max(140, nameWidth, Math.min(280, longest * 6 + 2 * PADDING))));

  const parts: string[] = [];
  let height = Math.max(shown ? 0 : 50, nameHeight);
  const fits = Math.floor((width - 2 * PADDING) / 6);
  for (const compartment of shown ?? []) {
    parts.push(`<path d="M0 ${height}H${width}" stroke="${colors.line}"/>`);
    height += 4;
    for (const row of compartment) {
      // By character: half of an emoji is no text.
      const text = row.length > fits ? `${Array.from(row).slice(0, fits - 1).join('')}…` : row;
      parts.push(`<text x="${PADDING}" y="${height + 11}">${escapeXml(text)}</text>`);
      height += ROW;
    }
    height += 4;
  }
  if (icon) parts.push(shapeSvg(icon, { fill: 'none', stroke: style.border ?? colors.line, strokeWidth: 1.25 }, { x: width - ICON - 5, y: 5, width: ICON, height: ICON }));

  return {
    width, height, shape: plain, symbol: false,
    ...(parts.length > 0 && { image: svgImage(frame(width, height, `<g font-family="${FONT}" font-size="11" fill="${escapeXml(colors.text)}">${parts.join('')}</g>`)) }),
    // From above the box, down into the first compartment.
    ...(shown ? { valign: 'top' as const, marginY: nameHeight - PADDING + 1 } : { valign: 'center' as const, marginY: 0 }),
  };
}

const frame = (width: number, height: number, content: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
