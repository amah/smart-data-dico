/**
 * The diagram as an SVG document, with real shapes and text. It asks Cytoscape
 * where everything is, through its public functions, and draws it again: what
 * the diagram's stylesheet uses, not all that Cytoscape can draw.
 */
import type { BoundingBoxOptions, Core, EdgeSingular, NodeSingular, Position } from 'cytoscape';
import { escapeXml } from '../../utils/diagramShapes';

const MARGIN = 10;
const PAPER = '#ffffff';

type Point = readonly [number, number];
type Element = NodeSingular | EdgeSingular;

// Two decimals are enough to print, and keep the file small.
const n = (value: number): string => String(Math.round(value * 100) / 100);
const points = (list: Point[]) => list.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');

function tag(name: string, attributes: Record<string, string | number | undefined>, content?: string): string {
  const text = Object.entries(attributes)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
    .map(([key, value]) => ` ${key}="${typeof value === 'number' ? n(value) : escapeXml(value)}"`).join('');
  return content === undefined ? `<${name}${text}/>` : `<${name}${text}>${content}</${name}>`;
}

/** Undefined, so left out, when nothing shows through. */
const opacityOf = (value: number) => (value < 1 ? value : undefined);

/** Outlines from -1 to 1, by the names Cytoscape gives them. */
const POLYGONS: Record<string, Point[]> = {
  diamond: [[0, -1], [1, 0], [0, 1], [-1, 0]],
  hexagon: [[-0.5, -1], [0.5, -1], [1, 0], [0.5, 1], [-0.5, 1], [-1, 0]],
  octagon: [[-0.414, -1], [0.414, -1], [1, -0.414], [1, 0.414], [0.414, 1], [-0.414, 1], [-1, 0.414], [-1, -0.414]],
  rhomboid: [[-1, -1], [0.333, -1], [1, 1], [-0.333, 1]],
  tag: [[-1, -1], [0.25, -1], [1, 0], [0.25, 1], [-1, 1]],
};

/** The outline of a node around its centre. */
export function outline(shape: string, { x, y }: Position, w: number, h: number, ink: Record<string, string | number | undefined>): string {
  const [left, top, right, bottom] = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
  const kind = shape.replace('-', '');
  if (POLYGONS[kind]) return tag('polygon', { points: points(POLYGONS[kind].map(([px, py]) => [x + (px * w) / 2, y + (py * h) / 2])), ...ink });
  if (kind === 'ellipse') return tag('ellipse', { cx: x, cy: y, rx: w / 2, ry: h / 2, ...ink });
  if (kind === 'cutrectangle') {
    const cut = 8;
    return tag('polygon', { points: points([[left + cut, top], [right - cut, top], [right, top + cut], [right, bottom - cut], [right - cut, bottom], [left + cut, bottom], [left, bottom - cut], [left, top + cut]]), ...ink });
  }
  if (kind === 'barrel') {
    const [side, end, bend] = [Math.min(15, h * 0.05), Math.min(100, w * 0.25), w * 0.05];
    const d = [
      ['M', left, top + side], ['L', left, bottom - side], ['Q', left + bend, bottom, left + end, bottom],
      ['L', right - end, bottom], ['Q', right - bend, bottom, right, bottom - side], ['L', right, top + side],
      ['Q', right - bend, top, right - end, top], ['L', left + end, top], ['Q', left + bend, top, left, top + side],
    ].map(([letter, ...at]) => letter + (at as number[]).map(n).join(' ')).join('');
    return tag('path', { d: `${d}Z`, ...ink });
  }
  return tag('rect', { x: left, y: top, width: w, height: h, rx: kind === 'roundrectangle' ? Math.min(w / 4, h / 4, 8) : undefined, ...ink });
}

/** Tip at 0,0 and pointing down, in units of the arrow's size. */
const ARROWS: Record<string, Point[]> = {
  vee: [[-0.15, -0.3], [0, 0], [0.15, -0.3], [0, -0.15]],
  triangle: [[-0.15, -0.3], [0, 0], [0.15, -0.3]],
  diamond: [[-0.15, -0.15], [0, -0.3], [0.15, -0.15], [0, 0]],
};

export interface Arrow { shape: string; isHollow: boolean; color: string; scale: number }

/** An arrowhead with its tip at `tip`, for a line that comes from `from`. */
export function arrowhead({ shape, isHollow, color, scale }: Arrow, from: Position, tip: Position, lineWidth: number, opacity: number): string {
  const drawing = ARROWS[shape];
  const length = Math.hypot(tip.x - from.x, tip.y - from.y);
  if (!drawing || length === 0) return '';
  const [dx, dy] = [(tip.x - from.x) / length, (tip.y - from.y) / length];
  const size = Math.max((lineWidth * 13.37) ** 0.9, 29) * scale;
  const at = points(drawing.map(([px, py]) => [tip.x + (dy * px + dx * py) * size, tip.y + (dy * py - dx * px) * size]));
  // The line ends at the tip, so the arrow covers it first.
  const cover = isHollow || opacity < 1 ? tag('polygon', { points: at, fill: PAPER }) : '';
  return cover + tag('polygon', isHollow
    ? { points: at, fill: 'none', stroke: color, 'stroke-width': lineWidth, 'stroke-opacity': opacityOf(opacity) }
    : { points: at, fill: color, 'fill-opacity': opacityOf(opacity) });
}

/** Through the middle between each two control points, as Cytoscape draws its curves. */
export function linePath(start: Position, controls: Position[], end: Position): string {
  const xy = (p: Position) => `${n(p.x)} ${n(p.y)}`;
  if (controls.length === 0) return `M${xy(start)}L${xy(end)}`;
  const curves = controls.map((c, i) => {
    const next = controls[i + 1];
    return `Q${xy(c)} ${xy(next ? { x: (c.x + next.x) / 2, y: (c.y + next.y) / 2 } : end)}`;
  });
  return `M${xy(start)}${curves.join('')}`;
}

/** Pulls an end back, so that a flat line doesn't show beside the point of its arrow. */
function shortened(tip: Position, from: Position, by: number): Position {
  const length = Math.hypot(tip.x - from.x, tip.y - from.y);
  return length <= by ? tip : { x: tip.x - ((tip.x - from.x) * by) / length, y: tip.y - ((tip.y - from.y) * by) / length };
}

function wrapped(text: string, maxWidth: number, widthOf: (text: string) => number): string[] {
  return text.split('\n').flatMap((line) => {
    const lines = [''];
    for (const word of line.split(' ')) {
      const longer = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (widthOf(longer) <= maxWidth || !lines[lines.length - 1]) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  });
}

const dashOf = (style: string, dashed: string) => ({ dashed, dotted: '1 1' })[style];

type Which = 'main' | 'source' | 'target';

function label(ele: Element, which: Which, opacity: number, measure: CanvasRenderingContext2D | null): string {
  const text = String(ele.style(which === 'main' ? 'label' : `${which}-label`) ?? '');
  if (!text.trim()) return '';
  const only = { includeNodes: false, includeEdges: false, includeOverlays: false, includeUnderlays: false, includeOutlines: false };
  const box = ele.boundingBox({ ...only, includeLabels: true, includeMainLabels: which === 'main', includeSourceLabels: which === 'source', includeTargetLabels: which === 'target' } as BoundingBoxOptions);
  if (!(box.w > 0)) return '';

  const size = ele.numericStyle('font-size');
  const family = ele.style('font-family');
  const [weight, slant] = [ele.style('font-weight'), ele.style('font-style')];
  if (measure) measure.font = `${slant} ${weight} ${size}px ${family}`;
  const widthOf = (t: string) => measure?.measureText(t).width ?? t.length * size * 0.6;
  const lines = ele.style('text-wrap') === 'wrap' ? wrapped(text, ele.numericStyle('text-max-width'), widthOf) : [text.replace(/\n/g, ' ')];

  const border = ele.numericStyle('text-border-width');
  const borderOpacity = ele.numericStyle('text-border-opacity') * opacity;
  const backOpacity = ele.numericStyle('text-background-opacity') * opacity;
  // Cytoscape adds two pixels around a label, for browsers that measure it differently.
  const edge = 2 + border / 2;
  const back = { x: box.x1 + edge, y: box.y1 + edge, width: Math.max(0, box.w - 2 * edge), height: Math.max(0, box.h - 2 * edge) };
  const hasBorder = border > 0 && borderOpacity > 0;
  const behind = backOpacity > 0 || hasBorder
    ? tag('rect', {
      ...back, rx: String(ele.style('text-background-shape')).startsWith('round') ? 2 : undefined,
      fill: backOpacity > 0 ? ele.style('text-background-color') : 'none', 'fill-opacity': opacityOf(backOpacity),
      ...(hasBorder && { stroke: ele.style('text-border-color'), 'stroke-width': border, 'stroke-opacity': opacityOf(borderOpacity) }),
    })
    : '';
  const padding = ele.numericStyle('text-background-padding');
  const row = (back.height - 2 * padding) / lines.length;
  const x = back.x + back.width / 2;
  // The baseline is about a third of the letter size under the middle of a row.
  const rows = lines.map((line, i) => tag('tspan', { x, y: back.y + padding + (i + 0.5) * row + size * 0.35 }, escapeXml(line))).join('');
  return behind + tag('text', {
    'font-family': family, 'font-size': size, 'font-weight': weight, 'font-style': slant === 'normal' ? undefined : slant,
    'text-anchor': 'middle', fill: ele.style('color'), 'fill-opacity': opacityOf(ele.numericStyle('text-opacity') * opacity),
  }, rows);
}

function nodeSvg(node: NodeSingular, measure: CanvasRenderingContext2D | null): string {
  const opacity = node.effectiveOpacity();
  const centre = node.position();
  const [w, h] = [node.width() + 2 * node.numericStyle('padding'), node.height() + 2 * node.numericStyle('padding')];
  const shape = String(node.style('shape'));
  const fillOpacity = node.numericStyle('background-opacity') * opacity;
  const border = node.numericStyle('border-width');
  const borderStyle = String(node.style('border-style'));
  const strokeOpacity = node.numericStyle('border-opacity') * opacity;

  const parts: string[] = [];
  if (fillOpacity > 0) parts.push(outline(shape, centre, w, h, { fill: node.style('background-color'), 'fill-opacity': opacityOf(fillOpacity) }));
  const drawing = String(node.style('background-image') ?? '');
  // Made by umlBox, which escapes what it puts in: its text stays text.
  const own = 'data:image/svg+xml;utf8,';
  if (drawing.startsWith(own)) {
    parts.push(tag('g', { transform: `translate(${n(centre.x - w / 2)} ${n(centre.y - h / 2)})`, opacity: opacityOf(opacity) }, decodeURIComponent(drawing.slice(own.length))));
  }
  if (border > 0 && strokeOpacity > 0) {
    const ink = { fill: 'none', stroke: node.style('border-color'), 'stroke-width': border, 'stroke-opacity': opacityOf(strokeOpacity), 'stroke-dasharray': dashOf(borderStyle, '4 2') };
    parts.push(outline(shape, centre, w, h, ink));
    if (borderStyle === 'double') parts.push(outline(shape, centre, w, h, { fill: 'none', stroke: PAPER, 'stroke-width': border / 3 }));
  }
  parts.push(label(node, 'main', opacity, measure));
  return parts.join('');
}

function edgeSvg(edge: EdgeSingular, measure: CanvasRenderingContext2D | null): string {
  const [start, end] = [edge.sourceEndpoint(), edge.targetEndpoint()];
  if (![start?.x, start?.y, end?.x, end?.y].every(Number.isFinite)) return '';
  const controls = edge.controlPoints() ?? [];
  const opacity = edge.effectiveOpacity();
  const lineOpacity = edge.numericStyle('line-opacity') * opacity;
  const width = edge.numericStyle('width');
  const scale = edge.numericStyle('arrow-scale');
  const arrow = (which: 'source' | 'target'): Arrow => ({
    shape: String(edge.style(`${which}-arrow-shape`)), isHollow: edge.style(`${which}-arrow-fill`) === 'hollow', color: edge.style(`${which}-arrow-color`), scale,
  });
  const [atStart, atEnd] = [arrow('source'), arrow('target')];
  const beforeEnd = controls[controls.length - 1] ?? start;
  const afterStart = controls[0] ?? end;
  const line = linePath(
    ARROWS[atStart.shape] ? shortened(start, afterStart, width * 2) : start, controls,
    ARROWS[atEnd.shape] ? shortened(end, beforeEnd, width * 2) : end,
  );
  return [
    tag('path', {
      d: line, fill: 'none', stroke: edge.style('line-color'), 'stroke-width': width, 'stroke-opacity': opacityOf(lineOpacity),
      'stroke-dasharray': dashOf(String(edge.style('line-style')), '6 3'),
    }),
    arrowhead(atStart, afterStart, start, width, lineOpacity),
    arrowhead(atEnd, beforeEnd, end, width, lineOpacity),
    label(edge, 'main', opacity, measure), label(edge, 'source', opacity, measure), label(edge, 'target', opacity, measure),
  ].join('');
}

/** What is drawn first is under the rest: packages from the outermost, then lines, then classes. */
function inDrawingOrder(cy: Core): Element[] {
  const depthOf = (node: NodeSingular) => (node.isParent() ? node.ancestors().length : Infinity);
  const rank = (ele: Element) => {
    const isNode = ele.isNode();
    const depth = isNode ? depthOf(ele as NodeSingular) : Math.max(depthOf((ele as EdgeSingular).source()), depthOf((ele as EdgeSingular).target()));
    // Endless minus endless is no number to sort by.
    return { ele, order: [Math.min(depth, Number.MAX_SAFE_INTEGER), isNode ? 1 : 0, ele.numericStyle('z-index')] };
  };
  return cy.elements().toArray().map((ele) => rank(ele as Element))
    .sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2])
    .map(({ ele }) => ele);
}

export function exportSvg(cy: Core): string {
  const box = cy.elements().boundingBox();
  const measure = document.createElement('canvas').getContext('2d');
  const view = { x: box.x1 - MARGIN, y: box.y1 - MARGIN, width: box.w + 2 * MARGIN, height: box.h + 2 * MARGIN };
  const drawn = inDrawingOrder(cy).filter((ele) => ele.visible())
    .map((ele) => (ele.isNode() ? nodeSvg(ele as NodeSingular, measure) : edgeSvg(ele as EdgeSingular, measure)));
  return tag('svg', {
    xmlns: 'http://www.w3.org/2000/svg', width: view.width, height: view.height, viewBox: [view.x, view.y, view.width, view.height].map(n).join(' '),
  }, tag('rect', { ...view, fill: PAPER }) + drawn.join('\n'));
}
