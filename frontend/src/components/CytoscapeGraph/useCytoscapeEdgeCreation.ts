import { useEffect, useState, useCallback, useRef } from 'react';
import type { Core } from 'cytoscape';
import { relationshipApi } from '../../services/api';
import type { Relationship, Cardinality } from '../../types';
import { apiErrorDetail } from '../../utils/apiErrorDetail';
import { mapGraphDataToCytoscape } from './mapGraphDataToCytoscape';

interface ConnectSource { id: string; label: string; service: string }

interface EdgeCreationState {
  /** Currently in "connect mode" — waiting for target click */
  connecting: boolean;
  /** Source node info for the pending connection */
  sourceNode: ConnectSource | null;
  /** Context menu state */
  contextMenu: { x: number; y: number; nodeId: string; nodeLabel: string; nodeService: string } | null;
  /** When both source and target are selected, show the modal */
  pendingEdge: { sourceId: string; sourceLabel: string; targetId: string; targetLabel: string; service: string } | null;
  /** Why the last attempt failed, shown in the modal. */
  error: string | null;
  /** Start connect mode from this entity; the next entity clicked is the target. */
  startConnect: (source: ConnectSource) => void;
  /** Cancel connect mode */
  cancelConnect: () => void;
  /** Close context menu */
  closeContextMenu: () => void;
  /** Confirm relationship creation */
  confirmEdge: (data: { description: string; sourceCardinality: Cardinality; targetCardinality: Cardinality; sourceName: string; targetName: string }) => Promise<void>;
  /** Cancel edge creation */
  cancelEdge: () => void;
}

export function useCytoscapeEdgeCreation(
  /** The live instance (state, not a ref) so handlers bind once it exists. */
  cy: Core | null,
  onEdgeCreated?: () => void,
): EdgeCreationState {
  const [connecting, setConnecting] = useState(false);
  const [sourceNode, setSourceNode] = useState<EdgeCreationState['sourceNode']>(null);
  const [contextMenu, setContextMenu] = useState<EdgeCreationState['contextMenu']>(null);
  const [pendingEdge, setPendingEdge] = useState<EdgeCreationState['pendingEdge']>(null);
  const [error, setError] = useState<string | null>(null);
  const connectingRef = useRef(false);
  const sourceNodeRef = useRef<EdgeCreationState['sourceNode']>(null);

  // Keep refs in sync for use in event handlers
  useEffect(() => {
    connectingRef.current = connecting;
    sourceNodeRef.current = sourceNode;
  }, [connecting, sourceNode]);

  useEffect(() => {
    if (!cy) return;

    // Right-click context menu
    const onCxttap = (evt: any) => {
      const node = evt.target;
      if (!node.isNode || !node.isNode() || node.isParent()) return;

      const renderedPos = node.renderedPosition();
      const container = cy.container();
      const rect = container?.getBoundingClientRect();

      const pointer = evt.originalEvent as MouseEvent | undefined;

      setContextMenu({
        x: pointer?.clientX ?? (rect?.left || 0) + renderedPos.x,
        y: pointer?.clientY ?? (rect?.top || 0) + renderedPos.y,
        nodeId: node.id(),
        nodeLabel: node.data('label'),
        nodeService: node.data('service'),
      });
    };

    // In connect mode, clicking a node completes the connection
    const onNodeTapForConnect = (evt: any) => {
      if (!connectingRef.current || !sourceNodeRef.current) return;

      const targetNode = evt.target;
      if (!targetNode.isNode || !targetNode.isNode() || targetNode.isParent()) return;
      if (targetNode.id() === sourceNodeRef.current.id) return; // Can't connect to self

      evt.stopPropagation();

      setError(null);
      setPendingEdge({
        sourceId: sourceNodeRef.current.id,
        sourceLabel: sourceNodeRef.current.label,
        targetId: targetNode.id(),
        targetLabel: targetNode.data('label'),
        service: sourceNodeRef.current.service,
      });

      setConnecting(false);
      setSourceNode(null);
      // Remove visual hint
      cy.nodes().removeClass('connect-source connect-target-hint');
    };

    // Background click cancels connect mode
    const onBgTapForConnect = (evt: any) => {
      if (!connectingRef.current) return;
      if (evt.target === cy) {
        setConnecting(false);
        setSourceNode(null);
        cy.nodes().removeClass('connect-source connect-target-hint');
      }
    };

    cy.on('cxttap', 'node[type = "entity"]', onCxttap);
    cy.on('tap', 'node[type = "entity"]', onNodeTapForConnect);
    cy.on('tap', onBgTapForConnect);

    return () => {
      cy.off('cxttap', 'node[type = "entity"]', onCxttap);
      cy.off('tap', 'node[type = "entity"]', onNodeTapForConnect);
      cy.off('tap', onBgTapForConnect);
    };
  }, [cy]);

  const startConnect = useCallback((source: ConnectSource) => {
    setSourceNode(source);
    setConnecting(true);
    setContextMenu(null);

    // Visual: highlight source, dim others
    if (cy) {
      cy.nodes().removeClass('connect-source connect-target-hint');
      const sourceEl = cy.getElementById(source.id);
      sourceEl.addClass('connect-source');
      cy.nodes('[type = "entity"]').not(sourceEl).addClass('connect-target-hint');
    }
  }, [cy]);

  const cancelConnect = useCallback(() => {
    setConnecting(false);
    setSourceNode(null);
    cy?.nodes().removeClass('connect-source connect-target-hint');
  }, [cy]);

  // Esc leaves connect mode.
  useEffect(() => {
    if (!connecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelConnect();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [connecting, cancelConnect]);

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  const confirmEdge = useCallback(async (data: {
    description: string;
    sourceCardinality: Cardinality;
    targetCardinality: Cardinality;
    sourceName: string;
    targetName: string;
  }) => {
    if (!pendingEdge) return;
    setError(null);

    const relationship: Relationship = {
      uuid: crypto.randomUUID(),
      description: data.description,
      source: {
        entity: pendingEdge.sourceId,
        cardinality: data.sourceCardinality,
        name: data.sourceName || undefined,
      },
      target: {
        entity: pendingEdge.targetId,
        cardinality: data.targetCardinality,
        name: data.targetName || undefined,
      },
    };

    try {
      await relationshipApi.createRelationship(pendingEdge.service, relationship);

      // Add the edge immediately, through the same mapping as fetched edges so
      // it gets its role labels and arrowheads.
      cy?.add(mapGraphDataToCytoscape([], [{
        id: relationship.uuid,
        source: pendingEdge.sourceId,
        target: pendingEdge.targetId,
        label: data.description,
        sourceCardinality: data.sourceCardinality,
        targetCardinality: data.targetCardinality,
        sourceName: data.sourceName || undefined,
        targetName: data.targetName || undefined,
      }]));

      setPendingEdge(null);
      onEdgeCreated?.();
    } catch (err) {
      console.error('Failed to create relationship:', err);
      setError(apiErrorDetail(err) ?? 'The server could not be reached. Check that it is running, then try again.');
    }
  }, [pendingEdge, cy, onEdgeCreated]);

  const cancelEdge = useCallback(() => {
    setPendingEdge(null);
    setError(null);
  }, []);

  return {
    connecting,
    sourceNode,
    contextMenu,
    pendingEdge,
    error,
    startConnect,
    cancelConnect,
    closeContextMenu,
    confirmEdge,
    cancelEdge,
  };
}
