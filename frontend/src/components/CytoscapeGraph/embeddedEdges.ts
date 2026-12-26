/**
 * Composition edges for attributes that hold a part, such as an `Address` value
 * object (#embed): UML allows writing `shippingAddress: Address` as an attribute
 * or as a line, and the line shows the link. One edge per attribute, from the
 * owner, resolved against the classifiers on the canvas.
 *
 * Pure function — unit-tested in isolation.
 */
import type { ElementDefinition } from 'cytoscape';
import type { DiagramNode } from './diagramModel';
import type { DetailMode } from './CytoscapeGraph.types';

export function buildEmbeddedEdges(nodes: DiagramNode[], viewMode: DetailMode): ElementDefinition[] {
  const shown = new Set(nodes.map((n) => n.id));
  return nodes.flatMap((node) => (node.data?.ownedAttributes ?? [])
    .filter((a) => a.aggregation === 'composite' && a.type?.id && a.type.id !== node.id && shown.has(a.type.id))
    .map((a) => ({
      group: 'edges' as const,
      data: {
        id: `embed:${node.id}:${a.name}`,
        source: node.id, // owner = the whole
        target: a.type!.id!, // the part
        edgeKind: 'association',
        edgeType: 'composition',
        viewMode,
        label: a.name,
        // Filled diamond at the owner (composition); no other arrowhead.
        sourceArrow: 'diamond',
        targetArrow: 'none',
        sourceEndLabel: '',
        targetEndLabel: '',
      },
    })));
}
