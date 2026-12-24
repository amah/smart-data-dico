import type { ElementDefinition } from 'cytoscape';
import type { GraphNode, GraphEdge } from '../../types';
import { MULTIPLICITY_PATTERN } from '../../utils/uml';
import { mergeRelationshipEdges } from './mergeEdges';
import { structuralArrows } from './arrowShapes';
import { buildEmbeddedEdges } from './embeddedEdges';
import { buildInheritanceEdges } from './inheritanceEdges';

/**
 * Format the label shown at one end of a relationship edge.
 *
 * Rule: many → `*` (alone, or "<role> *"). one → role only, or empty
 * when the role is unset. The "1" glyph is implicit; only multiplicity
 * deserves visual weight on the edge. An exact UML multiplicity, such as
 * `0..1`, is always shown.
 */
export function formatEndLabel(name?: string, cardinality?: string): string {
  const role = name?.trim() ?? '';
  if (cardinality && MULTIPLICITY_PATTERN.test(cardinality)) return role ? `${role} ${cardinality}` : cardinality;
  if (cardinality === 'many') return role ? `${role} *` : '*';
  return role;
}

export function mapGraphDataToCytoscape(
  nodes: GraphNode[],
  edges: GraphEdge[],
  parentMapping?: Record<string, string>,
): ElementDefinition[] {
  const elements: ElementDefinition[] = [];

  for (const node of nodes) {
    const entity = node.data;
    const pkCount = entity?.attributes?.filter((a) => a.primaryKey).length ?? 0;
    const attrCount = entity?.attributes?.length ?? 0;
    const displayLabel = node.label;

    elements.push({
      group: 'nodes',
      data: {
        id: node.id,
        label: node.label,
        displayLabel,
        service: node.service,
        type: node.type,
        attrCount,
        pkCount,
        description: entity?.description ?? '',
        attributes: entity?.attributes ?? [],
        expanded: false,
        ...(parentMapping?.[node.id] ? { parent: parentMapping[node.id] } : {}),
      },
    });
  }

  // Merge reciprocal relationship records into one edge per entity pair, with
  // arrowheads driven by navigability (an arrowhead at each named end). A
  // relationship navigable both ways → one double-headed edge (#bidi).
  for (const edge of mergeRelationshipEdges(edges)) {
    // Navigability arrowheads: a single open arrow at the navigable end, and
    // NO arrowheads when navigable both ways (UML plain line). (#uml)
    const { sourceArrow, targetArrow } = structuralArrows(edge);
    elements.push({
      group: 'edges',
      data: {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label || '',
        // Raw cardinality + name preserved so tooltips/info panel can
        // still display them explicitly.
        sourceCardinality: edge.sourceCardinality ?? '',
        targetCardinality: edge.targetCardinality ?? '',
        ...(edge.sourceMultiplicity && { sourceMultiplicity: edge.sourceMultiplicity }),
        ...(edge.targetMultiplicity && { targetMultiplicity: edge.targetMultiplicity }),
        sourceName: edge.sourceName ?? '',
        targetName: edge.targetName ?? '',
        // Pre-computed display labels read by the stylesheet's
        // source-label / target-label bindings.
        sourceEndLabel: formatEndLabel(edge.sourceName, edge.sourceMultiplicity ?? edge.sourceCardinality),
        targetEndLabel: formatEndLabel(edge.targetName, edge.targetMultiplicity ?? edge.targetCardinality),
        // Arrowhead shapes read by the stylesheet ('none' | 'vee' | 'diamond').
        sourceArrow,
        targetArrow,
      },
    });
  }

  // Structure includes containment (@Embedded) and generalization (orm.extends),
  // so they appear here too — the ORM overlay only adds annotations on top of
  // the same connection set.
  elements.push(...buildEmbeddedEdges(nodes, 'structural'));
  elements.push(...buildInheritanceEdges(nodes));

  return elements;
}
