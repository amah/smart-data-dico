import type { ElementDefinition } from 'cytoscape';
import type { StereotypesById } from '../../utils/uml';
import { structuralArrows } from './arrowShapes';
import type { DiagramEdge, DiagramEnd, DiagramNode } from './diagramModel';
import { buildEmbeddedEdges } from './embeddedEdges';
import { buildInheritanceEdges } from './inheritanceEdges';
import { mergeEdges } from './mergeEdges';
import { nodeLabel, umlNodeData } from './umlLabel';

/** What UML writes at an association end: its name and multiplicity, e.g. `items 1..*`. */
export const formatEndLabel = ({ name, multiplicity }: DiagramEnd): string => [name?.trim(), multiplicity].filter(Boolean).join(' ');

/** What the details panel tells about an edge, and its labels. */
export function endData({ sourceEnd, targetEnd }: Pick<DiagramEdge, 'sourceEnd' | 'targetEnd'>) {
  return { sourceEnd, targetEnd, sourceEndLabel: formatEndLabel(sourceEnd), targetEndLabel: formatEndLabel(targetEnd) };
}

/** What a node carries in every view, for tooltips and the details panel. */
export function classifierData(node: DiagramNode, parentMapping?: Record<string, string>) {
  const attributes = node.data?.ownedAttributes ?? [];
  return {
    id: node.id,
    label: node.label,
    service: node.service,
    type: 'entity',
    attrCount: attributes.length,
    pkCount: attributes.filter((a) => a.isID).length,
    description: node.data?.description ?? '',
    attributes,
    operations: node.data?.ownedOperations ?? [],
    expanded: false,
    ...(parentMapping?.[node.id] ? { parent: parentMapping[node.id] } : {}),
  };
}

export function mapGraphDataToCytoscape(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  parentMapping?: Record<string, string>,
  stereotypes?: StereotypesById,
): ElementDefinition[] {
  return [
    ...nodes.map((node): ElementDefinition => {
      const uml = umlNodeData(node.data, stereotypes);
      return { group: 'nodes', data: { ...classifierData(node, parentMapping), displayLabel: nodeLabel({ label: node.label, ...uml }), ...uml } };
    }),
    ...mergeEdges(edges).map((edge): ElementDefinition => ({
      group: 'edges',
      // Arrowhead shapes read by the stylesheet ('none' | 'vee' | 'diamond').
      data: { id: edge.id, source: edge.source, target: edge.target, label: edge.label, ...endData(edge), ...structuralArrows(edge) },
    })),
    ...buildEmbeddedEdges(nodes, 'structural'),
    ...buildInheritanceEdges(nodes),
  ];
}
