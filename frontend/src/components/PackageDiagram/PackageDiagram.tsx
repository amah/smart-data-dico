/**
 * PackageDiagram — the whole model at a glance: a UML package diagram with a
 * dashed arrow from each package to those it depends on. Where exploring starts,
 * and quick to draw whatever the size of the packages.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from '../../navigation';
import type { ElementDefinition, StylesheetStyle } from 'cytoscape';
import { useMay } from '../../hooks/useCanEdit';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { usePackageOverview } from '../../hooks/usePackageOverview';
import { useThemedStylesheet } from '../../hooks/useThemedStylesheet';
import { urlIn } from '../../utils/areas';
import { listen } from '../CytoscapeGraph/listen';
import { resolveColor } from '../../utils/lookColor';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
import { PANEL_WIDTH, fitPadding } from '../CytoscapeGraph/diagramViewport';
import { useCytoscapeInstance } from '../CytoscapeGraph/useCytoscapeInstance';
import { useCytoscapeLayout } from '../CytoscapeGraph/useCytoscapeLayout';
import { EmptyState, HeaderSelect, HeaderTools } from '../ui';
import PackageDetails from './PackageDetails';
import { entitiesOf, packageGraph, type PackageGraph } from './packageGraph';

/**
 * With more dependencies than this, the arrows would hide the packages: they are
 * put in rows instead, with only the arrows of the chosen one.
 */
const MAX_ARROWS = 60;
const isDense = (graph: PackageGraph) => graph.dependencies.length > MAX_ARROWS;

function stylesheet(): StylesheetStyle[] {
  const text = resolveColor('--text');
  const line = resolveColor('--text-muted');
  const accent = resolveColor('--accent');
  const styles = {
    node: {
      label: 'data(label)', width: 'data(width)', height: 64, shape: 'polygon',
      // UML's folder: a box with a tab at the top left.
      'shape-polygon-points': '-1 -1 -0.35 -1 -0.35 -0.68 1 -0.68 1 1 -1 1',
      'text-valign': 'center', 'text-halign': 'center', 'text-margin-y': 8, 'text-wrap': 'wrap', 'line-height': 1.35,
      'font-size': 13, color: text, 'background-color': resolveColor('--bg-raised'), 'border-width': 1.5, 'border-color': line,
    },
    edge: {
      width: 1.5, 'line-style': 'dashed', 'line-color': line, 'curve-style': 'bezier',
      'target-arrow-shape': 'vee', 'target-arrow-color': line, 'arrow-scale': 1.2,
      label: 'data(count)', 'font-size': 11, color: text,
      'text-background-color': resolveColor('--bg'), 'text-background-opacity': 1, 'text-background-padding': '3px',
    },
    'edge[?dense]': { visibility: 'hidden' },
    '.away': { opacity: 0.25 },
    'edge.near': { visibility: 'visible', 'line-color': accent, 'target-arrow-color': accent, width: 2 },
    'node.chosen': { 'border-color': accent, 'border-width': 3 },
  };
  return Object.entries(styles).map(([selector, style]) => ({ selector, style }) as unknown as StylesheetStyle);
}

function toElements(graph: PackageGraph): ElementDefinition[] {
  const { packages, dependencies } = graph;
  // Starting from a circle rather than at random gives the same picture each time.
  const position = (i: number) => {
    const angle = (2 * Math.PI * i) / packages.length;
    const radius = 60 * packages.length;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  };
  return [
    ...packages.map((p, i) => ({ data: { id: p.name, label: `${p.name}\n${entitiesOf(p)}`, width: Math.max(130, p.name.length * 8 + 32) }, position: position(i) })),
    ...dependencies.map((d) => ({ data: { id: `${d.from}→${d.to}`, source: d.from, target: d.to, count: d.count, dense: isDense(graph) } })),
  ];
}

export default function PackageDiagram() {
  const { overview, failed, retry } = usePackageOverview();
  const compact = useCompactScreen();
  const canAdd = useMay('packages.add');
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);

  // Read again on every visit: only draw again when something changed.
  const text = overview && JSON.stringify(packageGraph(overview));
  const graph = useMemo(() => (text === undefined ? undefined : (JSON.parse(text) as PackageGraph)), [text]);
  const elements = useMemo(() => (graph ? toElements(graph) : []), [graph]);
  const refitRef = useRef<(() => void) | null>(null);
  const { cyRef, cy } = useCytoscapeInstance(containerRef, elements, useThemedStylesheet(stylesheet), refitRef);
  const { runLayout } = useCytoscapeLayout(cyRef);

  // The chosen package is in the address, like the entity in other diagrams.
  const [params, setParams] = useSearchParams();
  const chosen = params.get('package');
  const [openDependency, setOpenDependency] = useState<string>();
  const choose = useCallback((name: string | null, dependency?: string) => {
    setOpenDependency(dependency);
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (name) next.set('package', name);
      else next.delete('package');
      return next;
    }, { replace: true });
  }, [setParams]);

  /** Moves the chosen package out from under its details. */
  const showChosen = useCallback((duration: number) => {
    if (!cy || cy.destroyed() || !chosen) return;
    const node = cy.getElementById(chosen);
    if (node.empty()) return;
    const box = node.renderedBoundingBox();
    const right = cy.width() - (compact ? 0 : PANEL_WIDTH) - 24;
    const bottom = cy.height() * (compact ? 0.5 : 1) - 24;
    const by = { x: Math.min(0, right - box.x2), y: Math.min(0, bottom - box.y2) };
    if (by.x || by.y) cy.animate({ panBy: by }, { duration });
  }, [cy, chosen, compact]);

  refitRef.current = () => {
    if (!cy || cy.destroyed()) return;
    cy.fit(undefined, fitPadding());
    // A few packages would otherwise fill the screen.
    if (cy.zoom() > 1.25) { cy.zoom(1.25); cy.center(); }
    showChosen(0);
  };

  useEffect(() => {
    if (!cy || cy.destroyed() || !graph) return;
    cy.minZoom(0.1);
    cy.one('layoutstop', () => refitRef.current?.());
    if (isDense(graph)) cy.layout({ name: 'grid', avoidOverlapPadding: 28, condense: true, animate: false }).run();
    else runLayout('fcose', 'TB', { animate: false, randomize: false, quality: 'proof', idealEdgeLength: 170 });
  }, [cy, graph, runLayout]);

  useEffect(() => {
    if (!cy) return;
    const open = (e: { target: { id: () => string } }) => navigate(urlIn('diagrams', { package: e.target.id() }));
    const pick = (e: { target: { id: () => string } }) => choose(e.target.id());
    const pickEdge = (e: { target: { data: (key: string) => string } }) => choose(e.target.data('source'), e.target.data('target'));
    const background = (e: { target: unknown }) => { if (e.target === cy) choose(null); };
    const pointer = (cursor: string) => () => { if (containerRef.current) containerRef.current.style.cursor = cursor; };
    return listen(cy, [
      ['tap', 'node', pick],
      ['dbltap', 'node', open],
      ['tap', 'edge', pickEdge],
      ['tap', null, background],
      ['mouseover', 'node, edge', pointer('pointer')],
      ['mouseout', 'node, edge', pointer('')],
    ]);
  }, [cy, choose, navigate]);

  useEffect(() => {
    if (!cy || cy.destroyed()) return;
    cy.batch(() => {
      cy.elements().removeClass('chosen near away');
      const node = chosen ? cy.getElementById(chosen) : cy.collection();
      if (node.empty()) return;
      const near = node.closedNeighborhood();
      node.addClass('chosen');
      near.edges().addClass('near');
      cy.elements().not(near).addClass('away');
    });
    showChosen(200);
  }, [cy, chosen, showChosen]);

  if (!graph) {
    return failed
      ? <EmptyState kind="error" inline title="The packages could not be read" message="Check that the server is running." action={{ label: 'Try again', onClick: retry }} />
      : <EmptyState kind="loading" inline />;
  }
  if (graph.packages.length === 0) return <EmptyState inline title="No packages yet" message={canAdd ? 'Create one from the Home page. It will appear here.' : undefined} />;

  const node = graph.packages.find((p) => p.name === chosen);
  return (
    <div className="h-full flex flex-col">
      <HeaderTools>
        <HeaderSelect aria-label="Package" className="w-48 max-sm:w-auto max-sm:flex-1" value={node?.name ?? ''} onChange={(e) => choose(e.target.value || null)}>
          <option value="">All packages ({graph.packages.length})</option>
          {graph.packages.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </HeaderSelect>
      </HeaderTools>
      <div className="relative flex-1 min-h-0">
        <div ref={containerRef} className="absolute inset-0" />
        <p className="absolute left-3 bottom-2 m-0 max-sm:hidden pointer-events-none" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
          {isDense(graph) ? 'Click a package to see what it depends on.' : 'An arrow points to a package that is needed.'} Double-click a package to open it.
        </p>
        <DiagramViewportControl cyRef={cyRef} />
        {node && <PackageDetails key={node.name} node={node} graph={graph} openDependency={openDependency} onSelect={choose} onClose={() => choose(null)} compact={compact} />}
      </div>
    </div>
  );
}
