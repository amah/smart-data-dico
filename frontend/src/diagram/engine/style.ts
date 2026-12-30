/** Our looks as a stylesheet of Cytoscape. */
import type { EdgeSingular, NodeSingular, StylesheetStyle } from 'cytoscape';
import type { Arrow, BoxLook, Color, Condition, DiagramItem, LineLook, Look, Value } from '../types';
import { shapesByName, type DiagramShape } from '../shapes';
import { umlBox, type Box } from '../umlBox';
import { TAB_PADDING } from './packageTabs';
import { LOOP_AT_LEFT, SELF_LOOP } from './selfLoop';

type Element = NodeSingular | EdgeSingular;
type Paint = (color: Color) => string;
type AnyLook = BoxLook & LineLook;
type Style = Record<string, unknown>;
type Translate<K extends keyof AnyLook> = (value: NonNullable<AnyLook[K]>, paint: Paint, look: AnyLook) => Style;

const itemOf = (element: Element) => element.data() as DiagramItem;

/** The same for a fixed value and for one that is worked out. */
function asked<T, R>(value: Value<T>, to: (value: T) => R): R | ((element: Element) => R) {
  if (typeof value !== 'function') return to(value);
  return (element) => to((value as (item: DiagramItem) => T)(itemOf(element)));
}
const same = <T>(name: string) => (value: Value<T>): Style => ({ [name]: asked(value, (v) => v) });
const color = (...names: string[]) => (value: Value<Color>, paint: Paint): Style => Object.fromEntries(names.map((name) => [name, asked(value, paint)]));
const px = (name: string) => (value: number): Style => ({ [name]: `${value}px` });

const ARROWS: Record<Arrow, [shape: string, fill?: string]> = {
  none: ['none'], open: ['vee'], triangle: ['triangle', 'hollow'], 'triangle-filled': ['triangle', 'filled'],
  diamond: ['diamond', 'hollow'], 'diamond-filled': ['diamond', 'filled'],
};
const arrow = (end: 'source' | 'target') => (value: Arrow): Style => {
  const [shape, fill] = ARROWS[value];
  return { [`${end}-arrow-shape`]: shape, ...(fill && { [`${end}-arrow-fill`]: fill }) };
};

const TRANSLATIONS: { [K in Exclude<keyof AnyLook, 'uml'>]-?: Translate<K> } = {
  label: same('label'),
  textColor: color('color'),
  textOpacity: same('text-opacity'),
  fontSize: same('font-size'),
  fontFamily: same('font-family'),
  fontWeight: same('font-weight'),
  italic: (yes) => ({ 'font-style': yes ? 'italic' : 'normal' }),
  labelWidth: (width) => ({ 'text-wrap': 'wrap', 'text-max-width': `${Math.min(width, 9999)}px` }),
  breakWords: (yes) => ({ 'text-overflow-wrap': yes ? 'anywhere' : 'whitespace' }),
  lineHeight: same('line-height'),
  labelX: same('text-margin-x'),
  labelY: same('text-margin-y'),
  labelBack: color('text-background-color'),
  labelBackOpacity: same('text-background-opacity'),
  labelBackPadding: px('text-background-padding'),
  labelBackRound: (yes) => ({ 'text-background-shape': yes ? 'roundrectangle' : 'rectangle' }),
  labelBorder: color('text-border-color'),
  labelBorderWidth: same('text-border-width'),
  labelBorderOpacity: same('text-border-opacity'),
  opacity: same('opacity'),
  hidden: (yes) => ({ visibility: yes ? 'hidden' : 'visible' }),
  layer: same('z-index'),

  shape: (shape, paint, look) => {
    if (shape !== 'target') return same('shape')(shape);
    const [dot, ring] = [paint(look.border as Color), paint(look.fill as Color)];
    // The gradient is twice as wide as the symbol.
    return { shape: 'ellipse', 'background-fill': 'radial-gradient', 'background-gradient-stop-colors': `${dot} ${dot} ${ring} ${ring}`, 'background-gradient-stop-positions': '0% 28% 31% 100%' };
  },
  points: (points) => ({ 'shape-polygon-points': points.join(' ') }),
  width: same('width'),
  height: same('height'),
  padding: px('padding'),
  fill: color('background-color'),
  fillOpacity: same('background-opacity'),
  border: color('border-color'),
  borderWidth: same('border-width'),
  borderStyle: same('border-style'),
  borderOpacity: same('border-opacity'),
  outline: color('outline-color'),
  outlineWidth: same('outline-width'),
  outlineOffset: same('outline-offset'),
  labelAt: (at) => ({
    'text-halign': 'center',
    ...(at === 'tab'
      ? { 'text-valign': 'top', 'text-margin-x': (n: Element) => n.data('tabX') ?? 0, 'text-margin-y': -TAB_PADDING }
      : same('text-valign')(at)),
  }),
  veil: color('overlay-color'),
  veilOpacity: same('overlay-opacity'),
  smooth: (yes) => (yes ? { 'transition-property': 'border-width, border-color, overlay-opacity', 'transition-duration': 150 } : {}),

  line: color('line-color', 'source-arrow-color', 'target-arrow-color'),
  lineWidth: same('width'),
  lineStyle: same('line-style'),
  lineOpacity: same('line-opacity'),
  startArrow: arrow('source'),
  endArrow: arrow('target'),
  arrowSize: same('arrow-scale'),
  startLabel: same('source-label'),
  endLabel: same('target-label'),
  startLabelAt: same('source-text-offset'),
  endLabelAt: same('target-text-offset'),
  labelLevel: (yes) => ({ 'text-rotation': yes ? 'none' : 'autorotate' }),
  loopAt: (side) => (side === 'left' ? LOOP_AT_LEFT : (SELF_LOOP as unknown as { style: Style }).style),
};

/** Works out each box once, however many properties ask for it. */
function umlStyle({ label, rows, look, text, line, background }: NonNullable<BoxLook['uml']>, borderWidth: BoxLook['borderWidth'], paint: Paint, shapes: ReturnType<typeof shapesByName>): Style {
  const colors = { text: paint(text), line: paint(line), background: paint(background) };
  const known = new WeakMap<object, { of: unknown[]; box: Box }>();
  const boxOf = (node: NodeSingular): Box => {
    const item = itemOf(node);
    const own = look?.(item);
    const [name, compartments] = [label(item), rows?.(item)];
    const of = [name, compartments, ...Object.values(own ?? {})];
    const before = known.get(item);
    if (before && before.of.length === of.length && before.of.every((v, i) => v === of[i])) return before.box;
    const box = umlBox(name, compartments, { ...own, ...(own?.fill && { fill: paint(own.fill) }), ...(own?.border && { border: paint(own.border) }) }, shapes, colors);
    known.set(item, { of, box });
    return box;
  };
  const from = (get: (box: Box) => unknown) => (node: NodeSingular) => get(boxOf(node));
  return {
    label: (n: NodeSingular) => label(itemOf(n)),
    shape: from((b) => b.shape), width: from((b) => b.width), height: from((b) => b.height),
    'text-halign': 'center', 'text-valign': from((b) => b.valign), 'text-margin-y': from((b) => b.marginY),
    'background-image': from((b) => b.image ?? 'none'), 'background-width': '100%', 'background-height': '100%', 'background-clip': 'none',
    // A symbol is an image with these colors, and has no box around it.
    'background-opacity': from((b) => (b.symbol ? 0 : 1)),
    ...(borderWidth !== undefined && { 'border-width': (n: NodeSingular) => (boxOf(n).symbol ? 0 : typeof borderWidth === 'function' ? borderWidth(itemOf(n)) : borderWidth) }),
  };
}

function styleOf(look: AnyLook, paint: Paint, shapes: ReturnType<typeof shapesByName>): Style {
  const style: Style = {};
  for (const [name, value] of Object.entries(look)) {
    if (name === 'uml' || value === undefined) continue;
    Object.assign(style, (TRANSLATIONS[name as keyof typeof TRANSLATIONS] as Translate<keyof AnyLook>)(value as never, paint, look));
  }
  return look.uml ? { ...style, ...umlStyle(look.uml, look.borderWidth, paint, shapes) } : style;
}

const quoted = (value: string | number) => (typeof value === 'number' ? String(value) : value.includes('"') ? `'${value}'` : `"${value}"`);

function conditions(condition: Condition): string {
  return Object.entries(condition).map(([field, value]) => {
    if (typeof value === 'boolean') return `[${value ? '?' : '!'}${field}]`;
    return typeof value === 'object' ? `[${field} != ${quoted(value.not)}]` : `[${field} = ${quoted(value)}]`;
  }).join('');
}

const KINDS = { box: 'node', group: ':parent', line: 'edge' };
const listOf = <T>(one: T | T[] | undefined): Array<T | undefined> => (one === undefined ? [undefined] : Array.isArray(one) ? one : [one]);

export function selectorOf(look: Look): string {
  const kind = look.for ? KINDS[look.for] : '';
  return listOf(look.when).flatMap((when) => listOf(look.marked).map((mark) => (
    `${kind}${when ? conditions(when) : ''}${mark === undefined ? '' : mark === 'selected' ? ':selected' : `.${mark}`}` || '*'
  ))).join(', ');
}

/** Of every diagram, before its looks. */
const ALWAYS = [SELF_LOOP, { selector: 'edge', style: { 'curve-style': 'bezier' } }] as unknown as StylesheetStyle[];

export function stylesheetOf(looks: Look[], paint: Paint, shapes?: DiagramShape[]): StylesheetStyle[] {
  const known = shapesByName(shapes);
  return [...ALWAYS, ...looks.map((look) => ({ selector: selectorOf(look), style: styleOf(look.look as AnyLook, paint, known) }) as unknown as StylesheetStyle)];
}
