import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import type { ElementDefinition } from 'cytoscape';
import type { Stereotype } from '../../types';
import type { UmlProperty } from '../../types/uml';
import { ATTRIBUTES_SHOWN } from './DiagramBoundary';
import type { CytoscapeGraphProps, LayoutName, LayoutDirection } from './CytoscapeGraph.types';
import { useFetchGraphData } from '../../hooks/useFetchGraphData';
import { useCreatedElements } from './useCreatedElements';
import { configApi, servicesApi, stereotypeApi } from '../../services/api';
import type { DiagramShape } from '../../utils/diagramShapes';
import { useStoredState } from '../../hooks/useStoredState';
import { MAX_DETAILED } from './umlBox';
import { compileStyleRules, type ElementStyle, type StyleRule } from '../../utils/elementStyle';
import { isEmbeddable } from './physicalElements';
import { buildViewElements } from './viewElementBuilders';
import { stereotypesById, type StereotypesById } from '../../utils/uml';
import { useCytoscapeInstance } from './useCytoscapeInstance';
import { useCytoscapeLayout } from './useCytoscapeLayout';
import { useCytoscapeStyles } from './useCytoscapeStyles';
import { withEdits, type NodeEdit } from './nodeEdits';
import { useCytoscapeInteractions } from './useCytoscapeInteractions';
import { useEntityInUrl } from './useEntityInUrl';
import { useFormatPainter, CLEAR_STYLE } from './useFormatPainter';
import { useCytoscapePersistence } from './useCytoscapePersistence';
import { useCytoscapeCaseOverlay } from './useCytoscapeCaseOverlay';
import CytoscapeToolbar from './CytoscapeToolbar';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { recenterDiagram, showAboveSheet } from './diagramViewport';
import CytoscapeTooltip from './CytoscapeTooltip';
import CytoscapeInfoPanel, { SHEET_FRACTION } from './CytoscapeInfoPanel';
import CytoscapeLegend from './CytoscapeLegend';
import { useCytoscapeEdgeCreation } from './useCytoscapeEdgeCreation';
import CreateRelationshipModal from './CreateRelationshipModal';
import { useCytoscapeEntityCreation } from './useCytoscapeEntityCreation';
import CreateEntityModal from './CreateEntityModal';
import DiagramViewportControl from './DiagramViewportControl';
import DiagramContextMenu from './DiagramContextMenu';

export default function CytoscapeGraph({
  service: serviceProp,
  viewMode = 'structural',
  initialLayoutId,
  caseId,
}: CytoscapeGraphProps) {
  const params = useParams<{ service?: string; entity?: string }>();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);

  const service = serviceProp || params.service;
  const entity = params.entity;

  // State
  const [layoutName, setLayoutName] = useState<LayoutName>('fcose');
  const [layoutDirection, setLayoutDirection] = useState<LayoutDirection>('TB');
  const [layoutRan, setLayoutRan] = useState(false);
  // Structural view: overlay the ORM class model (toggled from the legend).
  const [ormOverlay, setOrmOverlay] = useState(false);

  // Element Styles (#element-style): named styles + binding rules, fetched once.
  const [elementStyles, setElementStyles] = useState<ElementStyle[]>([]);
  const [styleRules, setStyleRules] = useState<StyleRule[]>([]);
  const [shapes, setShapes] = useState<DiagramShape[]>();
  const [stereotypes, setStereotypes] = useState<StereotypesById>(new Map());
  useEffect(() => {
    let alive = true;
    Promise.all([
      configApi.getEffectiveElementStyles().catch((): ElementStyle[] => []),
      configApi.getStyleRules().catch((): StyleRule[] => []),
      configApi.getEffectiveShapes().catch((): DiagramShape[] => []),
      stereotypeApi.getAll('entity').catch((): Stereotype[] => []),
    ]).then(([s, r, own, list]) => {
      if (!alive) return;
      setElementStyles(s);
      setStyleRules(r);
      setShapes(own);
      setStereotypes(stereotypesById(list));
    });
    return () => { alive = false; };
  }, []);
  const compiledStyleRules = useMemo(() => compileStyleRules(styleRules), [styleRules]);

  // Fetch data
  const { nodes, edges, loading, error, services } = useFetchGraphData(service, entity);
  // Attributes and operations are in the details of a class; in its box only when asked for.
  // The choice is remembered, but a large diagram starts without them.
  const [storedMembers, setStoredMembers] = useStoredState(ATTRIBUTES_SHOWN, 'hidden', (raw): raw is 'shown' | 'hidden' => raw === 'shown' || raw === 'hidden');
  const [membersChoice, setMembersChoice] = useState<boolean>();
  const members = membersChoice ?? (storedMembers === 'shown' && nodes.length <= MAX_DETAILED);
  const toggleMembers = () => {
    setMembersChoice(!members);
    setStoredMembers(members ? 'hidden' : 'shown');
  };
  const { withCreated, addNode, addEdge } = useCreatedElements(nodes, edges);

  // Attributes of embeddable classes, so the physical info panel can show the
  // columns an attribute holding one adds to its owner's table.
  const embeddables = useMemo(() => new Map<string, UmlProperty[]>(
    nodes.filter(isEmbeddable).map((n) => [n.id, n.data?.ownedAttributes ?? []]),
  ), [nodes]);

  // What was styled, hidden or moved away since the data was fetched, for when the diagram is built again.
  const edits = useRef({ since: nodes, byNode: new Map<string, NodeEdit>() });
  if (edits.current.since !== nodes) edits.current = { since: nodes, byNode: new Map() };
  const remember = useCallback((packageName: string, name: string, edit: NodeEdit) => {
    const key = `${packageName}/${name}`;
    edits.current.byNode.set(key, { ...edits.current.byNode.get(key), ...edit });
  }, []);

  // Build Cytoscape elements
  const elements = useMemo<ElementDefinition[]>(() => {
    const { nodes, edges } = withCreated();
    if (nodes.length === 0) return [];

    let parentMapping: Record<string, string> | undefined;
    let compoundNodes: ElementDefinition[] = [];

    // When more than one package is on the canvas, surround each with a labelled
    // bounding box (compound node) as a delimiter, instead of colouring every
    // node by package.
    const pkgServices = Array.from(new Set(nodes.map((n) => n.service).filter(Boolean)));
    if (pkgServices.length > 1) {
      parentMapping = {};
      for (const n of nodes) {
        if (n.service) parentMapping[n.id] = `pkg:${n.service}`;
      }
      compoundNodes = pkgServices.map((svc) => ({
        group: 'nodes' as const,
        data: { id: `pkg:${svc}`, label: svc, service: svc },
      }));
    }

    // Mode-aware element builder (#183) — structural (± ORM overlay) / physical.
    const entityElements = buildViewElements(viewMode, nodes, edges, parentMapping, {
      orm: ormOverlay,
      elementStyles,
      compiledStyleRules,
      stereotypes,
      members,
    });
    return [...compoundNodes, ...withEdits(entityElements, edits.current.byNode, elementStyles)];
  }, [withCreated, viewMode, ormOverlay, elementStyles, compiledStyleRules, stereotypes, members]);

  // Styles (theme-aware)
  const { stylesheet, serviceColorMap } = useCytoscapeStyles(
    { current: null } as any, // Will be set after instance creation
    services,
    elementStyles,
    shapes,
  );

  // Create Cytoscape instance
  const refitRef = useRef<(() => void) | null>(null);
  const { cyRef, cy } = useCytoscapeInstance(containerRef, elements, stylesheet, refitRef);

  // Re-apply styles when cyRef changes (for theme sync)
  useCytoscapeStyles(cyRef, services, elementStyles, shapes);

  // Layout
  const { runLayout } = useCytoscapeLayout(cyRef);

  // Persistence
  const persistence = useCytoscapePersistence(cyRef);

  // Load layouts list when service changes
  useEffect(() => {
    persistence.loadLayouts(service);
  }, [service]); // eslint-disable-line react-hooks/exhaustive-deps

  // Navigation callback for node clicks
  const handleNodeClick = useCallback(
    (svc: string, entityName: string) => {
      navigate(`/packages/${svc}/entities/${entityName}`);
    },
    [navigate],
  );

  // Format painter (#element-style) — style entities from the diagram: copy a
  // format from an entity or the list, then paint targets. Persists system.style.
  const painter = useFormatPainter(cy, elementStyles, service, (svc, name, styleName) => remember(svc, name, { styleName }));

  // Interactions — default tap navigates; Alt/Option click opens info panel.
  // Pass `cy` (state) so the hook re-runs when the instance is created.
  const { tooltip, infoPanel, setInfoPanel, applySearchFilter, focusedId, enterFocus, exitFocus } =
    useCytoscapeInteractions(
      cy,
      (packageName) => navigate(`/diagram/${encodeURIComponent(packageName)}`),
      painter.interceptTap,
    );

  useEntityInUrl(cy, infoPanel, setInfoPanel, enterFocus);

  const compact = useCompactScreen();
  // Phones need to zoom out further for the whole model to fit.
  useEffect(() => {
    cy?.minZoom(compact ? 0.15 : 0.3);
  }, [cy, compact]);

  // On phones the details open as a bottom sheet: keep what they describe in
  // the visible part of the canvas above it.
  const detailId = infoPanel?.id;
  useEffect(() => {
    if (!compact || !cy || !detailId) return;
    const focused = focusedId === detailId;
    const showDetailed = () => {
      const node = cy.getElementById(detailId);
      showAboveSheet(cy, focused ? node.closedNeighborhood() : node, SHEET_FRACTION, focused);
    };
    showDetailed();
    // Do the same after a rotation, instead of fitting the whole model.
    refitRef.current = showDetailed;
    return () => { refitRef.current = null; };
  }, [compact, cy, detailId, focusedId]);

  // Apply a style to the currently-detailed entity (info-panel list + Paste),
  // reflecting the change back into the panel.
  const applyStyleFromPanel = useCallback(
    async (styleName: string | null) => {
      if (!infoPanel || infoPanel.type !== 'node' || !infoPanel.id || !cyRef.current) return;
      const node = cyRef.current.getElementById(infoPanel.id);
      if (!node || node.length === 0) return;
      await painter.applyToNode(node as any, styleName);
      const cleared = !styleName || styleName === CLEAR_STYLE;
      setInfoPanel({ ...infoPanel, styleName: cleared ? undefined : styleName });
    },
    [infoPanel, cyRef, painter, setInfoPanel],
  );

  // All package names, for the info panel's "Move to package" picker (#move-entity).
  const [allPackages, setAllPackages] = useState<string[]>([]);
  useEffect(() => {
    servicesApi.getAllServices().then((r) => setAllPackages(r?.data ?? [])).catch(() => {});
  }, []);

  // Move the detailed entity to another package (#move-entity). The UUID is kept
  // so references survive; the node then lives elsewhere, so we drop it from this
  // (visible-only) diagram and close the panel.
  const moveEntityFromPanel = useCallback(
    async (targetPackage: string) => {
      if (!infoPanel || infoPanel.type !== 'node' || !infoPanel.id || !infoPanel.service || !cyRef.current) return;
      try {
        await servicesApi.moveEntity(infoPanel.service, infoPanel.label, targetPackage);
        remember(infoPanel.service, infoPanel.label, { isGone: true });
      } catch {
        return;
      }
      const node = cyRef.current.getElementById(infoPanel.id);
      if (node && node.length > 0) node.remove();
      setInfoPanel(null);
    },
    [infoPanel, cyRef, setInfoPanel],
  );

  // Hide / unhide the detailed entity (#hide-model-data). Persists the reserved
  // system.hidden flag, then dims the node in place for immediate feedback — the
  // node stays this session so the toggle works both ways; a fresh diagram fetch
  // (visible-only) drops hidden entities as usual.
  const toggleHiddenFromPanel = useCallback(
    async () => {
      if (!infoPanel || infoPanel.type !== 'node' || !infoPanel.id || !infoPanel.service || !cyRef.current) return;
      const next = !infoPanel.hidden;
      try {
        await servicesApi.setEntityHidden(infoPanel.service, infoPanel.label, next);
        remember(infoPanel.service, infoPanel.label, { hidden: next });
      } catch {
        return; // leave the panel state untouched on failure
      }
      const node = cyRef.current.getElementById(infoPanel.id);
      if (node && node.length > 0) {
        node.data('hidden', next);
        node.style('opacity', next ? 0.35 : 1);
      }
      setInfoPanel({ ...infoPanel, hidden: next });
    },
    [infoPanel, cyRef, setInfoPanel],
  );

  // Case overlay (renamed from perspective in #121)
  useCytoscapeCaseOverlay(cy, caseId);

  // Edge creation (right-click or the info panel → connect)
  const edgeCreation = useCytoscapeEdgeCreation(cy, addEdge);
  const { startConnect } = edgeCreation;
  // Every entity must be a visible, clickable target, so leave focus mode and
  // close the panel that covers part of the canvas.
  const connectFrom = useCallback(
    (id: string, label: string, svc: string) => {
      exitFocus();
      setInfoPanel(null);
      if (compact && cy) {
        // Opening the details zoomed in; bring the other entities back into view.
        cy.stop();
        recenterDiagram(cy);
      }
      startConnect({ id, label, service: svc });
    },
    [cy, compact, exitFocus, setInfoPanel, startConnect],
  );

  // Entity creation (background right-click or toolbar "+")
  const packageOptions = useMemo(() => {
    const set = new Set<string>(services);
    if (service) set.add(service);
    return Array.from(set).sort();
  }, [services, service]);
  const entityCreation = useCytoscapeEntityCreation(cy, {
    packageOptions,
    defaultPackage: service || packageOptions[0] || '',
    stereotypes,
    onEntityCreated: addNode,
  });

  // Run layout after elements load (once)
  useEffect(() => {
    if (elements.length > 0 && cyRef.current && !layoutRan) {
      if (initialLayoutId) {
        persistence.loadLayout(initialLayoutId);
      } else {
        // Small delay to ensure cy has rendered
        const timer = setTimeout(() => {
          runLayout(layoutName, layoutDirection);
        }, 100);
        return () => clearTimeout(timer);
      }
      setLayoutRan(true);
    }
  }, [elements, cyRef.current]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle layout changes
  const handleLayoutChange = useCallback(
    (name: LayoutName) => {
      setLayoutName(name);
      runLayout(name, layoutDirection);
    },
    [runLayout, layoutDirection],
  );

  const handleDirectionChange = useCallback(
    (dir: LayoutDirection) => {
      setLayoutDirection(dir);
      runLayout(layoutName, dir);
    },
    [runLayout, layoutName],
  );

  const handleRunLayout = useCallback(() => {
    runLayout(layoutName, layoutDirection);
  }, [runLayout, layoutName, layoutDirection]);

  const handleSaveLayout = useCallback(
    (name: string) => {
      persistence.saveLayout(name, service);
    },
    [persistence, service],
  );

  if (error) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="alert alert-error max-w-md">
          <span>Failed to load graph: {error}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <CytoscapeToolbar
        cyRef={cyRef}
        layoutName={layoutName}
        layoutDirection={layoutDirection}
        onLayoutChange={handleLayoutChange}
        onDirectionChange={handleDirectionChange}
        onRunLayout={handleRunLayout}
        members={members}
        onToggleMembers={toggleMembers}
        onSearch={applySearchFilter}
        layouts={persistence.layouts}
        onSaveLayout={handleSaveLayout}
        onLoadLayout={persistence.loadLayout}
        onDeleteLayout={persistence.deleteLayout}
        exportFilenameBase={service}
        onAddEntity={packageOptions.length > 0 ? () => entityCreation.startCreate(service || packageOptions[0]) : undefined}
        painter={painter}
        styles={elementStyles}
      />

      <div className="relative flex-1 min-h-0">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-base-100/50 z-30">
            <span className="loading loading-spinner loading-lg" />
          </div>
        )}

        {!loading && elements.length === 0 && (
          <div className="flex items-center justify-center h-full text-base-content/50">
            No entities to display
          </div>
        )}

        {/* Cytoscape container */}
        <div ref={containerRef} className="w-full h-full" style={{ cursor: 'pointer' }} />

        {/* Persistent recovery action: remains available even when every model
            element has been panned outside the visible canvas. */}
        {elements.length > 0 && <DiagramViewportControl cyRef={cyRef} />}

        {/* Legend overlay */}
        {elements.length > 0 && (
          <CytoscapeLegend
            serviceColorMap={serviceColorMap}
            showCaseStates={!!caseId}
            viewMode={viewMode}
            orm={ormOverlay}
            onToggleOrm={viewMode === 'structural' ? () => setOrmOverlay((v) => !v) : undefined}
          />
        )}

        {/* Format-painter save error — a style change that couldn't be persisted
            was rolled back; tell the user why instead of failing silently. */}
        {painter.error && (
          <div
            className="absolute top-2 left-1/2 -translate-x-1/2 z-50 alert alert-error shadow-lg py-2 px-3 text-sm max-w-md flex items-center gap-3"
            role="alert"
          >
            <span>{painter.error}</span>
            <button className="btn btn-xs btn-ghost" onClick={painter.clearError} aria-label="Dismiss">&times;</button>
          </div>
        )}

        {/* Tooltip overlay — yields to the menu, the form, and a panel that
            already describes the hovered entity. */}
        {tooltip && !edgeCreation.contextMenu && !edgeCreation.pendingEdge && !entityCreation.pending
          && !(infoPanel?.type === 'node' && infoPanel.label === tooltip.label && infoPanel.service === tooltip.service)
          && <CytoscapeTooltip data={tooltip} />}

        {/* Focus mode banner — exit affordance while an entity is focused. */}
        {focusedId && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 w-max max-w-[calc(100%-1rem)] bg-base-100 border border-base-300 shadow-lg px-3 py-1.5 rounded-full flex items-center gap-3 text-sm">
            <span className="opacity-70">Focused — direct neighbours only</span>
            <button className="btn btn-xs max-sm:h-11 btn-ghost shrink-0" onClick={exitFocus}>
              Exit focus{!compact && ' (Esc)'}
            </button>
          </div>
        )}

        {/* Info panel */}
        {infoPanel && (
          <CytoscapeInfoPanel
            data={infoPanel}
            onClose={() => setInfoPanel(null)}
            onNavigate={handleNodeClick}
            embeddables={embeddables}
            styles={elementStyles}
            onApplyStyle={applyStyleFromPanel}
            onCopyFormat={(name) => painter.copyAndArm(name)}
            onPasteFormat={() => painter.clipboard && applyStyleFromPanel(painter.clipboard === CLEAR_STYLE ? null : painter.clipboard)}
            clipboard={painter.clipboard}
            onToggleHidden={toggleHiddenFromPanel}
            packages={allPackages}
            onMoveEntity={moveEntityFromPanel}
            onConnect={infoPanel.id && infoPanel.service
              ? () => connectFrom(infoPanel.id!, infoPanel.label, infoPanel.service!)
              : undefined}
          />
        )}

        {/* Context menu */}
        {edgeCreation.contextMenu && (
          <DiagramContextMenu
            x={edgeCreation.contextMenu.x}
            y={edgeCreation.contextMenu.y}
            entityLabel={edgeCreation.contextMenu.nodeLabel}
            onConnect={() => {
              const { nodeId, nodeLabel, nodeService } = edgeCreation.contextMenu!;
              connectFrom(nodeId, nodeLabel, nodeService);
            }}
            onOpen={() => {
              handleNodeClick(edgeCreation.contextMenu!.nodeService, edgeCreation.contextMenu!.nodeLabel);
              edgeCreation.closeContextMenu();
            }}
            onClose={edgeCreation.closeContextMenu}
          />
        )}

        {/* Connect mode banner */}
        {edgeCreation.connecting && edgeCreation.sourceNode && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 w-max max-w-[calc(100%-1rem)] bg-primary text-primary-content px-4 py-2 rounded-lg shadow-lg flex items-center gap-3 text-sm">
            <span>{compact ? 'Tap' : 'Click'} a target entity to connect from <strong>{edgeCreation.sourceNode.label}</strong></span>
            <button className="btn btn-xs max-sm:h-11 btn-ghost shrink-0" onClick={edgeCreation.cancelConnect}>Cancel{!compact && ' (Esc)'}</button>
          </div>
        )}
      </div>

      {/* Relationship creation modal */}
      {edgeCreation.pendingEdge && (
        <CreateRelationshipModal
          sourceLabel={edgeCreation.pendingEdge.sourceLabel}
          targetLabel={edgeCreation.pendingEdge.targetLabel}
          onConfirm={edgeCreation.confirmEdge}
          onCancel={edgeCreation.cancelEdge}
          error={edgeCreation.error}
          saving={edgeCreation.saving}
        />
      )}

      {/* Entity creation modal */}
      {entityCreation.pending && (
        <CreateEntityModal
          packageOptions={entityCreation.pending.packageOptions}
          defaultPackage={entityCreation.pending.defaultPackage}
          onConfirm={entityCreation.confirmCreate}
          onCancel={entityCreation.cancelCreate}
          error={entityCreation.error}
          saving={entityCreation.saving}
        />
      )}
    </div>
  );
}
