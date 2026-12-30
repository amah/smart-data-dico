/** Class and package diagrams as UML draws them, from plain data. */
import type { Color, DiagramBox, DiagramItem, DiagramLine, Look } from './types';

export interface UmlEnd {
  /** The role, such as `items`. */
  name?: string;
  /** Such as `0..*`. */
  multiplicity?: string;
  /** At the end of the whole. */
  aggregation?: 'shared' | 'composite';
  /** An arrowhead says that this end can be reached from the other. */
  navigable?: boolean;
}

export interface UmlClass {
  id: string;
  name: string;
  /** Between « and »: `interface`, `enumeration`, or a stereotype. */
  keywords?: string[];
  isAbstract?: boolean;
  /** Id of the package around it. */
  package?: string;
  /** The rows of each compartment under the name, such as attributes and operations. Without any, only the name. */
  compartments?: string[][];
}

export interface UmlRelation {
  id: string;
  /** Ids of classes. A generalization goes from the subclass to its superclass. */
  source: string;
  target: string;
  kind?: 'association' | 'generalization' | 'realization' | 'dependency';
  label?: string;
  sourceEnd?: UmlEnd;
  targetEnd?: UmlEnd;
}

export interface UmlModel { packages?: Array<{ id: string; name: string; parent?: string }>; classes: UmlClass[]; relations?: UmlRelation[] }

const endLabel = (end: UmlEnd = {}): string => [end.name, end.multiplicity].filter(Boolean).join(' ');
const endArrow = (end: UmlEnd = {}): string => (end.aggregation ? { shared: 'diamond-hollow', composite: 'diamond' }[end.aggregation] : end.navigable ? 'vee' : 'none');

/** For `<Diagram items>`, with `umlLooks()`. */
export function umlItems({ packages = [], classes, relations = [] }: UmlModel): DiagramItem[] {
  return [
    ...packages.map((p): DiagramBox => ({ id: p.id, label: p.name, ...(p.parent && { parent: p.parent }) })),
    ...classes.map((c): DiagramBox => ({
      id: c.id, type: 'entity', label: c.name, displayLabel: c.keywords?.length ? `«${c.keywords.join(', ')}»\n${c.name}` : c.name,
      ...(c.isAbstract && { isAbstract: true }), ...(c.package && { parent: c.package }), ...(c.compartments && { compartments: c.compartments }),
    })),
    ...relations.map((r): DiagramLine => ({
      id: r.id, source: r.source, target: r.target, label: r.label ?? '',
      edgeKind: r.kind === 'generalization' || r.kind === 'realization' ? 'inheritance' : r.kind ?? 'association',
      ...(r.kind === 'realization' && { realization: true }),
      sourceEndLabel: endLabel(r.sourceEnd), targetEndLabel: endLabel(r.targetEnd), sourceArrow: endArrow(r.sourceEnd), targetArrow: endArrow(r.targetEnd),
    })),
  ];
}

export interface UmlColors { text: Color; line: Color; background: Color; accent: Color }
const COLORS: UmlColors = { text: '#1c2128', line: '#57606a', background: '#ffffff', accent: '#0550ae' };

const FONT = 'ui-sans-serif, system-ui, sans-serif';

/**
 * How far an end label's centre is from its class: enough for half the text, and
 * for the arrowhead or diamond, so that it covers neither.
 */
export function endLabelOffset(label = '', arrow = 'none'): number {
  const halfText = label.length * 3; // at font size 11
  return Math.max(22, Math.min(halfText, 60) + (arrow === 'none' ? 8 : 24));
}

const isLoop = (line: DiagramItem) => line.source === line.target;

/** Colors can be CSS variables, such as `var(--text)`. */
export function umlLooks(colors: Partial<UmlColors> = {}, lookOf?: NonNullable<Extract<Look, { for: 'box' | 'group' }>['look']['uml']>['look']): Look[] {
  const { text, line, background, accent } = { ...COLORS, ...colors };
  return [
    // A classifier: a rectangle, with its compartments when they are given.
    {
      for: 'box', when: { type: 'entity' },
      look: {
        uml: { label: (n) => n.displayLabel ?? n.label ?? '', rows: (n) => n.compartments, look: lookOf, text, line, background },
        labelWidth: 400, lineHeight: 1.3, textColor: text, fontSize: 13, fontWeight: 'bold', fontFamily: FONT,
        fill: background, border: line, borderWidth: 1.5, smooth: true,
      },
    },
    { for: 'box', when: { type: 'entity' }, marked: 'hover', look: { borderWidth: 3, layer: 5, veil: accent, veilOpacity: 0.08 } },
    { for: 'box', when: { isAbstract: true }, look: { italic: true } },
    // A package: UML's folder, with the name in its tab.
    {
      for: 'group',
      look: {
        label: (n) => n.label ?? '', labelAt: 'tab', textColor: text, fontSize: 14, fontWeight: 'bold',
        shape: 'rectangle', fill: line, fillOpacity: 0.06, border: line, borderWidth: 1.5, padding: 28,
        labelBack: background, labelBackOpacity: 1, labelBackPadding: 6, labelBorder: line, labelBorderWidth: 1.5, labelBorderOpacity: 1,
      },
    },
    // Without arrowheads: an end has one when it can be reached.
    {
      for: 'line',
      look: {
        line, lineWidth: 1.5, lineOpacity: 0.7, endArrow: 'none', arrowSize: 1.2,
        startLabel: (e) => e.sourceEndLabel ?? '', endLabel: (e) => e.targetEndLabel ?? '',
        startLabelAt: (e) => endLabelOffset(e.sourceEndLabel, e.sourceArrow),
        // At the side of its box, a line to itself goes past the text of the line that leaves there.
        endLabelAt: (e) => endLabelOffset(e.targetEndLabel, e.targetArrow) + (isLoop(e) ? 28 : 0),
        fontSize: 11, fontFamily: FONT, textColor: text, labelBack: background, labelBackOpacity: 0.9, labelBackPadding: 3, labelBackRound: true,
      },
    },
    // Its name is level, beside the middle of the line, off the texts of the ends.
    {
      for: 'line', when: { edgeKind: 'association' },
      look: { label: (e) => e.label ?? '', labelLevel: true, labelX: 6, fontSize: 10, italic: true, textColor: text, labelBack: background, labelBackOpacity: 0.92, labelBackPadding: 2 },
    },
    { for: 'line', when: { edgeKind: 'dependency' }, look: { label: (e) => e.label ?? '', lineStyle: 'dashed', endArrow: 'open' } },
    { for: 'line', when: { targetArrow: 'vee' }, look: { endArrow: 'open', arrowSize: 1.2 } },
    { for: 'line', when: { sourceArrow: 'vee' }, look: { startArrow: 'open', arrowSize: 1.2 } },
    { for: 'line', when: { targetArrow: 'diamond' }, look: { endArrow: 'diamond-filled', arrowSize: 1.3 } },
    { for: 'line', when: { sourceArrow: 'diamond' }, look: { startArrow: 'diamond-filled', arrowSize: 1.3 } },
    { for: 'line', when: { sourceArrow: 'diamond-hollow' }, look: { startArrow: 'diamond', arrowSize: 1.3 } },
    { for: 'line', when: { targetArrow: 'diamond-hollow' }, look: { endArrow: 'diamond', arrowSize: 1.3 } },
    // A generalization: a hollow triangle at the superclass, and nothing at the ends.
    {
      for: 'line', when: { edgeKind: 'inheritance' },
      look: {
        label: (e) => e.label ?? '', line: text, lineOpacity: 0.8, lineStyle: 'solid', lineWidth: 1.5, endArrow: 'triangle', startArrow: 'none', arrowSize: 1.6,
        startLabel: '', endLabel: '', fontSize: 9, italic: true, textColor: text, labelBack: background, labelBackOpacity: 0.9,
      },
    },
    { for: 'line', when: { edgeKind: 'inheritance', realization: true }, look: { lineStyle: 'dashed' } },
  ];
}
