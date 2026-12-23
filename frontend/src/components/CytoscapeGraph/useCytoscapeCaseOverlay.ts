import { useEffect, useState } from 'react';
import type { Core } from 'cytoscape';
import { useService } from '../../kernel/useService';
import { CASE_SERVICE_TOKEN } from '../../kernel/tokens';
import type { CaseService } from '../../plugins/data-dictionary/services/CaseService';
import type { ResolvedCase } from '../../types';
import { setFade } from './fadeLayers';

export function useCytoscapeCaseOverlay(
  cy: Core | null,
  caseId?: string,
) {
  const caseService = useService<CaseService>(CASE_SERVICE_TOKEN);
  const [resolved, setResolved] = useState<ResolvedCase | null>(null);

  useEffect(() => {
    if (!caseId) {
      setResolved(null);
      return;
    }

    caseService.resolve(caseId).then(setResolved).catch(() => setResolved(null));
  }, [caseId, caseService]);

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
