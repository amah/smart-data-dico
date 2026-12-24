import { useEffect, useState, useCallback, useRef } from 'react';
import type { Core } from 'cytoscape';
import { relationshipApi } from '../../services/api';
import { Cardinality, type AggregationKind, type GraphEdge, type Relationship, type RelationshipEnd } from '../../types';
import { setMultiplicity } from '../../utils/uml';
import type { NewRelationship } from './CreateRelationshipModal';
import { apiErrorDetail } from '../../utils/apiErrorDetail';
import { mapGraphDataToCytoscape } from './mapGraphDataToCytoscape';
import { repaintFade, setFade } from './fadeLayers';
import { suppressNextContextMenu } from './suppressContextMenu';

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
  /** A save is in flight. */
  saving: boolean;
  /** Start connect mode from this entity; the next entity clicked is the target. */
  startConnect: (source: ConnectSource) => void;
  /** Cancel connect mode */
  cancelConnect: () => void;
  /** Close context menu */
  closeContextMenu: () => void;
  /** Confirm relationship creation */
  confirmEdge: (data: NewRelationship) => Promise<void>;
  /** Cancel edge creation */
  cancelEdge: () => void;
}

export function useCytoscapeEdgeCreation(
  /** The live instance (state, not a ref) so handlers bind once it exists. */
  cy: Core | null,
  onEdgeCreated?: (edge: GraphEdge) => void,
): EdgeCreationState {
  const [connecting, setConnecting] = useState(false);
  const [sourceNode, setSourceNode] = useState<EdgeCreationState['sourceNode']>(null);
  const [contextMenu, setContextMenu] = useState<EdgeCreationState['contextMenu']>(null);
  const [pendingEdge, setPendingEdge] = useState<EdgeCreationState['pendingEdge']>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // What is on screen now, for use after a save has been awaited.
  const latest = useRef({ cy, pendingEdge });
  latest.current = { cy, pendingEdge };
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

      suppressNextContextMenu();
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
    };

    // Background click cancels connect mode
    const onBgTapForConnect = (evt: any) => {
      if (!connectingRef.current) return;
      if (evt.target === cy) {
        setConnecting(false);
        setSourceNode(null);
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
  }, []);

  const cancelConnect = useCallback(() => {
    setConnecting(false);
    setSourceNode(null);
  }, []);

  // Mark the source and its possible targets, all at full strength. Tied to the
  // instance too, so the marks survive the graph being rebuilt.
  const sourceId = connecting ? sourceNode?.id : undefined;
  useEffect(() => {
    if (!cy || !sourceId) return;
    const sourceEl = cy.getElementById(sourceId);
    if (sourceEl.length === 0) {
      cancelConnect();
      return;
    }
    sourceEl.addClass('connect-source');
    cy.nodes('[type = "entity"]').not(sourceEl).addClass('connect-target-hint');
    setFade(cy, 'connect', () => cy.elements());
    return () => {
      if (cy.destroyed()) return;
      cy.nodes().removeClass('connect-source connect-target-hint');
      setFade(cy, 'connect', null);
    };
  }, [cy, sourceId, cancelConnect]);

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

  const confirmEdge = useCallback(async (data: NewRelationship) => {
    if (!pendingEdge || savingRef.current) return;
    setError(null);
    savingRef.current = true;
    setSaving(true);

    const end = (entity: string, field: string, multiplicity: string, aggregation?: AggregationKind): RelationshipEnd => setMultiplicity({
      entity,
      cardinality: multiplicity === '*' ? Cardinality.MANY : Cardinality.ONE,
      name: field || undefined,
      ...(aggregation && { aggregation }),
    }, multiplicity);
    const source = end(pendingEdge.sourceId, data.sourceField, data.sourceMultiplicity, data.sourceAggregation);
    const target = end(pendingEdge.targetId, data.targetField, data.targetMultiplicity);
    const relationship: Relationship = { uuid: crypto.randomUUID(), description: data.description, source, target };

    try {
      await relationshipApi.createRelationship(pendingEdge.service, relationship);
    } catch (err) {
      console.error('Failed to create relationship:', err);
      // The form may have been cancelled, or reopened for another pair.
      if (latest.current.pendingEdge === pendingEdge) {
        setError(apiErrorDetail(err) ?? 'The server could not be reached. Check that it is running, then try again.');
      }
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }

    // Saved. A drawing problem from here on must not read as a failed save, or
    // a retry would create a second relationship.
    setPendingEdge((current) => (current === pendingEdge ? null : current));
    const edge: GraphEdge = {
      id: relationship.uuid,
      source: pendingEdge.sourceId,
      target: pendingEdge.targetId,
      label: data.description,
      sourceCardinality: source.cardinality,
      targetCardinality: target.cardinality,
      ...(source.multiplicity && { sourceMultiplicity: source.multiplicity }),
      ...(target.multiplicity && { targetMultiplicity: target.multiplicity }),
      ...(source.aggregation && { sourceAggregation: source.aggregation }),
      sourceName: source.name,
      targetName: target.name,
    };
    try {
      // Add the edge immediately, through the same mapping as fetched edges so
      // it gets its role labels and arrowheads.
      const { cy } = latest.current;
      if (cy) {
        cy.add(mapGraphDataToCytoscape([], [edge]));
        repaintFade(cy); // it can bring a new neighbour into a search
      }
    } catch (err) {
      console.error('Relationship saved, but it could not be drawn:', err);
    }
    onEdgeCreated?.(edge);
  }, [pendingEdge, onEdgeCreated]);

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
    saving,
    startConnect,
    cancelConnect,
    closeContextMenu,
    confirmEdge,
    cancelEdge,
  };
}
