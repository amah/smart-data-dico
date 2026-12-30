import { useEffect, useState, useCallback, useRef } from 'react';
import type { DiagramEvent, DiagramView } from '../../diagram';
import { model } from '../../model/access';
import { Cardinality, type AggregationKind, type Relationship, type RelationshipEnd } from '../../types';
import { setMultiplicity } from '../../utils/uml';
import type { DiagramEdge } from './diagramModel';
import type { NewRelationship } from './CreateRelationshipModal';
import { apiErrorDetail } from '../../utils/apiErrorDetail';
import { mapGraphDataToCytoscape } from './mapGraphDataToCytoscape';
import { repaintFade, setFade } from './fadeLayers';
import { suppressNextContextMenu } from './suppressContextMenu';
import { isKeyForUs } from '../../look';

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
  view: DiagramView | null,
  onEdgeCreated?: (edge: DiagramEdge) => void,
): EdgeCreationState {
  const [connecting, setConnecting] = useState(false);
  const [sourceNode, setSourceNode] = useState<EdgeCreationState['sourceNode']>(null);
  const [contextMenu, setContextMenu] = useState<EdgeCreationState['contextMenu']>(null);
  const [pendingEdge, setPendingEdge] = useState<EdgeCreationState['pendingEdge']>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // What is on screen now, for use after a save has been awaited.
  const latest = useRef({ view, pendingEdge });
  latest.current = { view, pendingEdge };
  const connectingRef = useRef(false);
  const sourceNodeRef = useRef<EdgeCreationState['sourceNode']>(null);

  // Keep refs in sync for use in event handlers
  useEffect(() => {
    connectingRef.current = connecting;
    sourceNodeRef.current = sourceNode;
  }, [connecting, sourceNode]);

  useEffect(() => {
    if (!view) return;
    const entityOf = ({ box }: DiagramEvent) => (box && !box.isGroup && box.item.type === 'entity' ? box : undefined);

    // Right-click context menu
    const onMenu = (event: DiagramEvent) => {
      const entity = entityOf(event);
      if (!entity) return;
      suppressNextContextMenu();
      const rect = view.element.getBoundingClientRect();
      const { zoom, pan } = view;
      setContextMenu({
        x: event.pointer?.x ?? rect.left + entity.at.x * zoom + pan.x,
        y: event.pointer?.y ?? rect.top + entity.at.y * zoom + pan.y,
        nodeId: entity.id,
        nodeLabel: entity.item.label,
        nodeService: entity.item.service,
      });
    };

    // While connecting, a click on an entity completes the connection, and one
    // on the background cancels it.
    const onTap = (event: DiagramEvent) => {
      const source = sourceNodeRef.current;
      if (!connectingRef.current || !source) return;
      const target = entityOf(event);
      if (!target) {
        if (event.box || event.line) return;
      } else {
        if (target.id === source.id) return; // Can't connect to self
        setError(null);
        setPendingEdge({ sourceId: source.id, sourceLabel: source.label, targetId: target.id, targetLabel: target.item.label, service: source.service });
      }
      setConnecting(false);
      setSourceNode(null);
    };

    const off = [view.on('menu', onMenu), view.on('tap', onTap)];
    return () => off.forEach((stop) => stop());
  }, [view]);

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
    if (!view || !sourceId) return;
    if (!view.box(sourceId)) {
      cancelConnect();
      return;
    }
    const markThem = (source: string[], targets: string[]) => view.together(() => {
      view.mark('connect-source', source);
      view.mark('connect-target-hint', targets);
    });
    markThem([sourceId], view.boxes().filter((b) => b.item.type === 'entity' && b.id !== sourceId).map((b) => b.id));
    setFade(view, 'connect', () => [...view.boxes(), ...view.lines()].map((e) => e.id));
    return () => {
      if (view.isGone) return;
      markThem([], []);
      setFade(view, 'connect', null);
    };
  }, [view, sourceId, cancelConnect]);

  // Esc leaves connect mode.
  useEffect(() => {
    if (!connecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isKeyForUs(e)) cancelConnect();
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
      await model().save('associations.add', [pendingEdge.service, relationship]);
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
    const edge: DiagramEdge = {
      id: relationship.uuid,
      source: pendingEdge.sourceId,
      target: pendingEdge.targetId,
      label: data.description,
      // A field belongs to one entity and is drawn next to the one it leads to.
      sourceEnd: { name: target.name, multiplicity: data.sourceMultiplicity },
      targetEnd: { name: source.name, multiplicity: data.targetMultiplicity, aggregation: source.aggregation },
    };
    try {
      // Add the edge immediately, through the same mapping as fetched edges so
      // it gets its role labels and arrowheads.
      const { view } = latest.current;
      if (view) {
        view.add(mapGraphDataToCytoscape([], [edge]));
        repaintFade(view); // it can bring a new neighbour into a search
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
