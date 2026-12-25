/**
 * Generalization ("is-a") edges, and realization edges to interfaces (#185).
 * Neither is an association, so they are a kind of edge of their own. Those to a
 * classifier that isn't on the canvas are left out.
 */
import type { ElementDefinition } from 'cytoscape';
import { tagText } from '../../utils/umlElement';
import type { DiagramNode } from './diagramModel';

/** Inheritance strategy declared on a class (the `@Inheritance` on the root). */
export function inheritanceStrategy(node: DiagramNode): string {
  return tagText(node.data, 'persistence::MappedClass', 'inheritanceStrategy') ?? '';
}

export function buildInheritanceEdges(nodes: DiagramNode[]): ElementDefinition[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return nodes.flatMap((child) => {
    const edgesTo = (refs: Array<{ id?: string }> = [], realization: boolean) => [...new Set(refs.map((r) => r.id))].flatMap((id) => {
      const parent = id !== undefined && id !== child.id ? byId.get(id) : undefined;
      if (!parent) return [];
      return {
        group: 'edges' as const,
        data: {
          id: `${realization ? 'real' : 'isa'}:${child.id}->${parent.id}`,
          source: child.id,
          target: parent.id,
          edgeKind: 'inheritance',
          ...(realization && { realization: true }),
          // The root's strategy, if any, reads at the superclass end.
          label: realization ? '' : inheritanceStrategy(parent),
          sourceEndLabel: '',
          targetEndLabel: '',
        },
      };
    });
    return [...edgesTo(child.data?.generalizations, false), ...edgesTo(child.data?.interfaceRealizations, true)];
  });
}
