/**
 * Logical (ORM) view element builder (#184/#185): the class model plus what the
 * `persistence` profile says about its object-relational mapping.
 *
 *   - Node = class, named as in code (`MappedClass.className`), with
 *     «embeddable» / «mapped-super-class» lines. Compact: the mapping of each
 *     attribute is in the info panel (#188).
 *   - Association edges are annotated with fetch, cascade and orphanRemoval.
 *   - Generalizations are SEPARATE is-a edges (#185), never associations.
 *
 * Pure function of (nodes, edges, parentMapping) — unit-tested in isolation.
 */
import type { ElementDefinition } from 'cytoscape';
import type { StereotypesById } from '../../utils/uml';
import { tagFlag, tagList, tagText } from '../../utils/umlElement';
import { mappedArrows } from './arrowShapes';
import type { DiagramEdge, DiagramNode } from './diagramModel';
import { buildEmbeddedEdges } from './embeddedEdges';
import { buildInheritanceEdges, inheritanceStrategy } from './inheritanceEdges';
import { classifierData, endData } from './mapGraphDataToCytoscape';
import { mergeEdges } from './mergeEdges';
import { nodeLabel, umlNodeData } from './umlLabel';

export interface LogicalOptions {
  /** Show the ORM annotation (fetch · cascade · orphanRemoval) on association edges. */
  showAnnotations?: boolean;
  /** Stereotype id → name, for the «…» line. */
  stereotypes?: StereotypesById;
}

const CLASS = 'persistence::MappedClass';
const ASSOCIATION = 'persistence::MappedAssociation';

/** Class name shown on a logical node: the one in code, else the model's. */
export const logicalClassName = (node: DiagramNode): string => tagText(node.data, CLASS, 'className') ?? node.label;

/** Written as UML stereotypes (e.g. «embeddable») rather than as JPA `@`-annotations. */
export function logicalBadges(node: DiagramNode): string[] {
  return [
    ...(tagFlag(node.data, CLASS, 'embeddable') ? ['embeddable'] : []),
    ...(tagFlag(node.data, CLASS, 'mappedSuperclass') ? ['mapped-super-class'] : []),
  ];
}

/** Compact ORM annotation for an association edge ("LAZY · cascade: ALL · orphanRemoval"). */
export function logicalEdgeAnnotation(edge: Pick<DiagramEdge, 'appliedStereotypes'>): string {
  const cascade = tagList(edge, ASSOCIATION, 'cascade');
  return [
    tagText(edge, ASSOCIATION, 'fetch'),
    cascade.length > 0 && `cascade: ${cascade.join(', ')}`,
    tagFlag(edge, ASSOCIATION, 'orphanRemoval') && 'orphanRemoval',
  ].filter(Boolean).join(' · ');
}

export function buildLogicalElements(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  parentMapping?: Record<string, string>,
  options: LogicalOptions = {},
): ElementDefinition[] {
  const showAnnotations = options.showAnnotations ?? true;
  return [
    ...nodes.map((node): ElementDefinition => {
      const className = logicalClassName(node);
      const strategy = inheritanceStrategy(node);
      const uml = umlNodeData(node.data, options.stereotypes, logicalBadges(node));
      // The strategy is shown at the root of a hierarchy (#185).
      const labelBody = strategy ? `${className}\n{${strategy}}` : className;
      return {
        group: 'nodes',
        data: {
          // `label` stays the entity name, which its page is found by; `displayLabel` is what is drawn.
          ...classifierData(node, parentMapping),
          displayLabel: nodeLabel({ label: node.label, labelBody, ...uml }),
          labelBody,
          ...uml,
          viewMode: 'logical',
        },
      };
    }),
    ...mergeEdges(edges).map((edge): ElementDefinition => ({
      group: 'edges',
      data: {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        edgeKind: 'association',
        viewMode: 'logical',
        // Optional (toggle) — empty hides it.
        label: showAnnotations ? logicalEdgeAnnotation(edge) : '',
        ...endData(edge),
        ...mappedArrows(edge),
      },
    })),
    ...buildInheritanceEdges(nodes),
    ...buildEmbeddedEdges(nodes, 'logical'),
  ];
}
