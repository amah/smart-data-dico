import { useEffect, useState, useCallback, useRef } from 'react';
import type { Core } from 'cytoscape';
import { isCompactScreen } from '../../hooks/useCompactScreen';
import { fitPadding } from './diagramViewport';
import type { TooltipData, InfoPanelData } from './CytoscapeGraph.types';
import type { Attribute } from '../../types';
import { setFade } from './fadeLayers';

interface InteractionState {
  tooltip: TooltipData | null;
  infoPanel: InfoPanelData | null;
  setInfoPanel: (data: InfoPanelData | null) => void;
  applySearchFilter: (query: string) => void;
  /** Id of the currently focused node, or null. */
  focusedId: string | null;
  /** Focus an entity: zoom to its neighbourhood, detail it, dim the rest. */
  enterFocus: (nodeId: string) => void;
  /** Leave focus mode and restore the full graph. */
  exitFocus: () => void;
}

/** Compact key-facts subtitle shown under a neighbour in focus mode. */
export function focusSubtitle(pkCount: number, attrCount: number): string {
  const pk = pkCount > 0 ? 'PK · ' : '';
  return `${pk}${attrCount} attr${attrCount === 1 ? '' : 's'}`;
}

/** Just past Cytoscape's own double-tap window (250 ms). */
const DOUBLE_TAP_MS = 270;

export function useCytoscapeInteractions(
  cy: Core | null,
  onOpenPackage?: (packageName: string) => void,
  /** Format painter (#element-style): when it returns true it has painted the
   *  tapped node, so we skip opening the info panel. */
  interceptNodeTap?: (node: any) => boolean,
): InteractionState {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [infoPanel, setInfoPanel] = useState<InfoPanelData | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  // Mirror the focus id in a ref so event handlers / callbacks read the latest
  // value without re-binding.
  const focusedIdRef = useRef<string | null>(null);
  // Latest open-package callback, read from handlers without re-binding.
  const onOpenPackageRef = useRef(onOpenPackage);
  onOpenPackageRef.current = onOpenPackage;
  // Latest painter interceptor, read from the tap handler without re-binding.
  const interceptNodeTapRef = useRef(interceptNodeTap);
  interceptNodeTapRef.current = interceptNodeTap;

  const exitFocus = useCallback(() => {
    if (!cy || !focusedIdRef.current) return;
    setFade(cy, 'focus', null);
    cy.batch(() => {
      cy.elements().removeClass('focus-root focus-neighbor');
      // Clear the neighbour key-facts subtitle overrides.
      cy.nodes().forEach((n) => { n.removeStyle('label font-size width height text-valign'); });
    });
    cy.animate({ fit: { eles: cy.elements(), padding: fitPadding() } }, { duration: 350 });
    focusedIdRef.current = null;
    setFocusedId(null);
    setInfoPanel(null);
  }, [cy]);

  const enterFocus = useCallback(
    (nodeId: string) => {
      if (!cy) return;
      const node = cy.getElementById(nodeId);
      if (!node || node.length === 0 || node.isParent?.()) return;

      const hood = node.closedNeighborhood(); // node + neighbours + connecting edges

      cy.batch(() => {
        // Reset any prior focus styling first (switching focus between nodes).
        cy.elements().removeClass('focus-root focus-neighbor');
        cy.nodes().forEach((n) => { n.removeStyle('label font-size width height text-valign'); });
        // Clear selection so the :selected highlight doesn't fight focus styling.
        cy.elements().unselect();

        setFade(cy, 'focus', () => cy.getElementById(nodeId).closedNeighborhood());

        node.addClass('focus-root');
        // Keep the focused node's name visible (compact) — its full detail is in
        // the info panel.
        node.style({ label: (node.data('displayLabel') as string) || (node.data('label') as string) || '' });
        hood.nodes().not(node).addClass('focus-neighbor');

        // Direct neighbours → compact name + key-facts subtitle.
        hood.nodes().not(node).forEach((n) => {
          if (n.isParent?.()) return;
          const header = (n.data('displayLabel') as string) || (n.data('label') as string) || '';
          const subtitle = focusSubtitle(n.data('pkCount') || 0, n.data('attrCount') || 0);
          n.style({ label: `${header}\n${subtitle}`, 'font-size': 11 });
        });
      });

      // Animate the camera to the neighbourhood (outside the batch).
      cy.animate({ fit: { eles: hood, padding: 80 } }, { duration: 400 });

      // Focused entity → full detail in the info panel (clean, per-mode #188).
      setTooltip(null); // drop any lingering hover tooltip
      setInfoPanel(nodePanelData(node));
      focusedIdRef.current = nodeId;
      setFocusedId(nodeId);
    },
    [cy],
  );

  useEffect(() => {
    if (!cy) return;

    // Node hover - tooltip + hover class for styling
    const onMouseOver = (evt: any) => {
      const node = evt.target;
      if (node.isParent()) return;
      node.addClass('hover');
      const pos = node.renderedPosition();
      setTooltip({
        label: node.data('label'),
        description: node.data('description') || '',
        attrCount: node.data('attrCount') || 0,
        pkCount: node.data('pkCount') || 0,
        service: node.data('service') || '',
        position: { x: pos.x, y: pos.y - 40 },
      });
    };

    const onMouseOut = (evt: any) => {
      const node = evt.target;
      if (node && node.removeClass) node.removeClass('hover');
      setTooltip(null);
    };

    // Single tap → open the side panel (details). Double tap → focus.
    // Navigation to the entity page is via the panel's "View Entity Details".
    // Skip while edge-creation connect mode is active (that hook owns the tap).
    let pendingDetails: ReturnType<typeof setTimeout> | undefined;
    const onNodeTap = (evt: any) => {
      clearTimeout(pendingDetails);
      const node = evt.target;
      if (node.isParent()) return;
      if (cy.nodes('.connect-source').length > 0) return;
      // Format painter armed → paint this node instead of opening the panel.
      if (interceptNodeTapRef.current?.(node)) return;
      if (!isCompactScreen()) {
        setInfoPanel(nodePanelData(node));
        return;
      }
      // On phones the details sheet covers and moves the diagram, so wait until
      // this can't be the first half of a double tap.
      pendingDetails = setTimeout(() => setInfoPanel(nodePanelData(node)), DOUBLE_TAP_MS);
    };

    // Edge tap - show relationship details
    const onEdgeTap = (evt: any) => {
      clearTimeout(pendingDetails);
      const edge = evt.target;
      const sourceNode = cy.getElementById(edge.data('source'));
      const targetNode = cy.getElementById(edge.data('target'));

      setInfoPanel({
        type: 'edge',
        label: edge.data('label') || 'Relationship',
        sourceLabel: sourceNode.data('label'),
        targetLabel: targetNode.data('label'),
        sourceCardinality: edge.data('sourceCardinality'),
        targetCardinality: edge.data('targetCardinality'),
        sourceMultiplicity: edge.data('sourceMultiplicity'),
        targetMultiplicity: edge.data('targetMultiplicity'),
      });
    };

    // Double-tap an entity → focus on it (zoom to its neighbourhood, detail it,
    // dim the rest). Cancels the pending single-tap navigation. Replaces the old
    // zoom-driven attribute expansion.
    const onNodeDblTap = (evt: any) => {
      const node = evt.target;
      clearTimeout(pendingDetails);
      if (node.isParent()) return;
      // While connecting, every entity has to stay a clickable target.
      if (cy.nodes('.connect-source').length > 0) return;
      enterFocus(node.id());
    };

    // Double-tap a package box (compound parent node) → open its diagram. The
    // parent's label is the package/service name.
    const onPackageDblTap = (evt: any) => {
      if (cy.nodes('.connect-source').length > 0) return;
      const label = evt.target.data('label') || evt.target.data('service');
      if (label) onOpenPackageRef.current?.(label);
    };

    // Background tap clears the info panel and leaves focus mode.
    const onBgTap = (evt: any) => {
      if (evt.target !== cy) return; // ignore taps that hit an element
      clearTimeout(pendingDetails);
      setInfoPanel(null);
      exitFocus();
    };

    cy.on('mouseover', 'node[type = "entity"]', onMouseOver);
    cy.on('mouseout', 'node', onMouseOut);
    // Cytoscape sends no mouseout when the pointer leaves the canvas itself, or
    // when a form opens over it, which would leave the tooltip stuck.
    const container = cy.container();
    const onLeaveCanvas = () => {
      cy.nodes('.hover').removeClass('hover');
      setTooltip(null);
    };
    container?.addEventListener('mouseleave', onLeaveCanvas);
    cy.on('tap', 'node', onNodeTap);
    cy.on('tap', 'edge', onEdgeTap);
    cy.on('dbltap', 'node[type = "entity"]', onNodeDblTap);
    cy.on('dbltap', 'node:parent', onPackageDblTap);
    cy.on('tap', onBgTap);

    return () => {
      clearTimeout(pendingDetails);
      cy.off('mouseover', 'node[type = "entity"]', onMouseOver);
      cy.off('mouseout', 'node', onMouseOut);
      container?.removeEventListener('mouseleave', onLeaveCanvas);
      cy.off('tap', 'node', onNodeTap);
      cy.off('tap', 'edge', onEdgeTap);
      cy.off('dbltap', 'node[type = "entity"]', onNodeDblTap);
      cy.off('dbltap', 'node:parent', onPackageDblTap);
      cy.off('tap', onBgTap);
    };
  }, [cy, enterFocus, exitFocus]);

  // A rebuilt graph starts without focus styling, so end focus mode with the old one.
  useEffect(() => () => {
    focusedIdRef.current = null;
    setFocusedId(null);
  }, [cy]);

  // Esc leaves focus mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exitFocus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [exitFocus]);

  const applySearchFilter = useCallback(
    (query: string) => {
      if (!cy) return;

      if (!query.trim()) {
        cy.elements().removeClass('highlighted');
        setFade(cy, 'search', null);
        return;
      }

      const q = query.toLowerCase();
      cy.batch(() => {
        cy.elements().removeClass('highlighted');
        const findMatches = () => cy.nodes().filter(
          (n) =>
            n.data('label')?.toLowerCase().includes(q) ||
            n.data('description')?.toLowerCase().includes(q),
        );
        findMatches().addClass('highlighted');
        setFade(cy, 'search', () => findMatches().closedNeighborhood());
      });
    },
    [cy],
  );

  return { tooltip, infoPanel, setInfoPanel, applySearchFilter, focusedId, enterFocus, exitFocus };
}

/** Build the info-panel payload for a node (shared by tap + focus). */
function nodePanelData(node: any): InfoPanelData {
  return {
    type: 'node',
    id: node.id(),
    label: node.data('label'),
    service: node.data('service'),
    description: node.data('description'),
    attributes: node.data('attributes') as Attribute[],
    viewMode: node.data('viewMode'),
    constraints: node.data('constraints'),
    keywords: node.data('keywords'),
    isAbstract: node.data('isAbstract'),
    literals: node.data('literals'),
    styleName: node.data('styleName'),
    hidden: node.data('hidden') === true,
  };
}
