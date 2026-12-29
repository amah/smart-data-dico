import { useEffect } from 'react';
import type { Core } from 'cytoscape';
import { useAnswer } from '../../model/hooks';
import { setFade } from './fadeLayers';

export function useCytoscapeCaseOverlay(
  cy: Core | null,
  caseId?: string,
) {
  const { answer: resolved = null } = useAnswer('cases.resolved', caseId ? [caseId] : undefined);

  // Apply the overlay whenever the resolved case or the graph instance changes,
  // and clear it when the case goes away.
  useEffect(() => {
    if (!cy || !resolved) return;

    const entityUuids = new Set(resolved.resolvedNodes.map((n) => n.entityUuid));
    const rootUuids = new Set(resolved.resolvedNodes.filter((n) => n.isRoot).map((n) => n.entityUuid));
    const frontierUuids = new Set(resolved.resolvedNodes.filter((n) => n.isFrontier).map((n) => n.entityUuid));

    cy.batch(() => {
      // Reset all
      cy.elements().removeClass('case-root case-member case-frontier');

      // Highlight case members
      cy.nodes().forEach((node) => {
        const nodeId = node.id();
        if (!entityUuids.has(nodeId)) return;

        if (rootUuids.has(nodeId)) {
          node.addClass('case-root');
        } else if (frontierUuids.has(nodeId)) {
          node.addClass('case-frontier');
        } else {
          node.addClass('case-member');
        }
      });

    });

    // Fade everything but the members and the edges between them.
    setFade(cy, 'case', () => {
      const members = cy.nodes().filter((n) => entityUuids.has(n.id()));
      return members.union(members.edgesWith(members));
    });

    return () => {
      if (cy.destroyed()) return;
      cy.elements().removeClass('case-root case-member case-frontier');
      setFade(cy, 'case', null);
    };
  }, [resolved, cy]);

  return { resolved };
}
