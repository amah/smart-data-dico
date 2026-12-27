/**
 * Mode-aware Cytoscape element builders (#181/#183).
 *
 * One entry point — {@link buildViewElements} — selects a per-mode builder by
 * `viewMode` and produces the `ElementDefinition[]` fed to Cytoscape:
 *
 *   - `structural` → the UML class model, with the ORM mapping as an overlay
 *     (#184 labels/badges/edges)
 *   - `physical`   → DB table model from the `persistence` profile (#186
 *     tables/FK/join-tables, #187 logical↔physical drift overlay).
 *
 * All builders are pure functions of (nodes, edges, parentMapping) so each is
 * unit-testable in isolation. They share the package-compound `parentMapping`
 * and the same canvas/layout/export — only element building + styling differ.
 */
import type { ElementDefinition } from 'cytoscape';
import type { DiagramEdge, DiagramNode } from './diagramModel';
import type { ViewMode } from './viewMode';
import { mapGraphDataToCytoscape } from './mapGraphDataToCytoscape';
import { buildLogicalElements } from './logicalElements';
import { buildPhysicalElements } from './physicalElements';
import { applyElementStyles } from './applyElementStyles';
import { compartments } from './umlBox';
import type { StereotypesById } from '../../utils/uml';
import type { ElementStyle, CompiledStyleRule } from '../../utils/elementStyle';

export interface ViewOptions {
  /**
   * Structural view: overlay the ORM class model (class names, stereotype
   * badges, composition vs reference, inheritance is-a, embed links and the
   * fetch/cascade annotation). Toggled from the legend.
   */
  orm?: boolean;
  /** Element Styles (#element-style) + compiled binding rules; when present, a
   *  post-pass stamps `styleName` on nodes so the style selectors apply. */
  elementStyles?: ElementStyle[];
  compiledStyleRules?: CompiledStyleRule[];
  /** Draw attributes and operations in the boxes, not only the name. */
  members?: boolean;
  /** Stereotype id → name, for the «…» line above an entity's name. */
  stereotypes?: StereotypesById;
}

export function buildViewElements(
  viewMode: ViewMode,
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  parentMapping?: Record<string, string>,
  options: ViewOptions = {},
): ElementDefinition[] {
  let elements: ElementDefinition[];
  switch (viewMode) {
    case 'physical':
      elements = buildPhysicalElements(nodes, edges, parentMapping);
      break;
    case 'structural':
    default:
      // The ORM overlay reuses the logical builder; plain structural otherwise.
      elements = options.orm
        ? buildLogicalElements(nodes, edges, parentMapping, { showAnnotations: true, stereotypes: options.stereotypes })
        : mapGraphDataToCytoscape(nodes, edges, parentMapping, options.stereotypes);
  }
  if (options.elementStyles?.length) {
    elements = applyElementStyles(elements, nodes, options.elementStyles, options.compiledStyleRules ?? [], options.stereotypes);
  }
  spreadParallelLabels(elements);
  if (options.members) {
    for (const { data } of elements) {
      if (data.type === 'entity') data.compartments = compartments(viewMode === 'physical' ? 'physical' : 'structural', data as Parameters<typeof compartments>[1]);
    }
  }
  return elements;
}

const LABEL_LINE = 16;

/** Edges between the same two nodes have their names at the same height, one over the other. Gives each its own line. */
export function spreadParallelLabels(elements: ElementDefinition[]): void {
  const pairs = new Map<string, ElementDefinition[]>();
  for (const e of elements) {
    if (e.group !== 'edges') continue;
    const key = [e.data.source, e.data.target].sort().join('|');
    pairs.set(key, [...(pairs.get(key) ?? []), e]);
  }
  for (const edges of pairs.values()) {
    if (edges.length > 1) edges.forEach((e, i) => { e.data.labelShift = (i - (edges.length - 1) / 2) * LABEL_LINE; });
  }
}
