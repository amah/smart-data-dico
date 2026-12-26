/** Use case, component and deployment diagrams (UML), of a package or of the whole model. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ElementDefinition, EventObject, NodeSingular, StylesheetStyle } from 'cytoscape';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { useSystemModel } from '../../hooks/useSystemModel';
import { useThemedStylesheet } from '../../hooks/useThemedStylesheet';
import type { SystemMetaclass } from '../../types/system';
import { urlIn, type SystemView } from '../../utils/areas';
import { shapesByName } from '../../utils/diagramShapes';
import { KIND_LABEL, VIEW_OF, VIEWS } from '../../utils/system';
import { resolveColor } from '../CytoscapeGraph/cytoscapeStylesheet';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
import { fitPadding, PANEL_WIDTH, showAboveSheet } from '../CytoscapeGraph/diagramViewport';
import { umlBox, type BoxStyle } from '../CytoscapeGraph/umlBox';
import { useCytoscapeInstance } from '../CytoscapeGraph/useCytoscapeInstance';
import { useCytoscapeLayout } from '../CytoscapeGraph/useCytoscapeLayout';
import { Button, EmptyState } from '../ui';
import SystemForm from './SystemForm';
import SystemPanel from './SystemPanel';
import { systemGraph, type SystemBox } from './systemGraph';

/** Room for the text on a line, also inside a frame: ELK doesn't pass it on to what a node contains. */
const spacing = (compact: boolean) => ({
  'elk.spacing.nodeNode': compact ? 24 : 40, 'elk.layered.spacing.nodeNodeBetweenLayers': compact ? 80 : 150, 'elk.padding': '[top=30,left=20,bottom=20,right=20]',
});

/** More than this can't be read on one diagram: a package is chosen first. */
const MAX_BOXES = 150;
const SHAPES = shapesByName();
const LOOKS: Record<SystemBox['kind'], BoxStyle> = {
  Actor: { shape: 'actor' }, UseCase: { shape: 'ellipse' }, Component: { icon: 'component' }, Artifact: { icon: 'artifact' },
  Node: { icon: 'node' }, Device: { icon: 'node' }, ExecutionEnvironment: { icon: 'node' }, Interface: {},
};
const KEYWORDS: Partial<Record<SystemBox['kind'], string>> = { Component: 'component', Artifact: 'artifact', Device: 'device', ExecutionEnvironment: 'executionEnvironment' };

function stylesheet(): StylesheetStyle[] {
  const text = resolveColor('--text', '#1f2937');
  const muted = resolveColor('--text-muted', '#6b7280');
  const accent = resolveColor('--accent', '#4f46e5');
  const colors = { text, line: muted, background: resolveColor('--bg-raised', '#ffffff') };
  const cache = new Map<string, ReturnType<typeof umlBox>>();
  const boxOf = (n: { data: () => { label: string; kind: SystemBox['kind'] } }) => {
    const { label, kind } = n.data();
    let box = cache.get(`${kind} ${label}`);
    if (!box) cache.set(`${kind} ${label}`, (box = umlBox(label, undefined, LOOKS[kind], SHAPES, colors)));
    return box;
  };
  const of = (get: (box: ReturnType<typeof umlBox>) => unknown) => (n: never) => get(boxOf(n));
  const styles: Record<string, object> = {
    node: { label: 'data(label)', color: text, 'font-size': 13, 'text-wrap': 'wrap', 'text-halign': 'center' },
    'node[!isFrame][kind != "Interface"]': {
      shape: of((b) => b.shape), width: of((b) => b.width), height: of((b) => b.height), 'text-valign': of((b) => b.valign), 'text-margin-y': of((b) => b.marginY),
      'background-color': colors.background, 'background-opacity': of((b) => (b.symbol ? 0 : 1)), 'background-image': of((b) => b.image ?? 'none'), 'background-width': '100%', 'background-height': '100%',
      'border-width': of((b) => (b.symbol ? 0 : 1.5)), 'border-color': muted,
    },
    // A provided interface: UML's lollipop.
    'node[kind = "Interface"]': { shape: 'ellipse', width: 18, height: 18, 'background-color': colors.background, 'border-width': 1.5, 'border-color': muted, 'text-valign': 'bottom', 'text-margin-y': 4 },
    'node[?isFrame]': { shape: 'rectangle', 'background-color': resolveColor('--bg-subtle', '#f5f5f5'), 'border-width': 1.5, 'border-color': muted, 'text-valign': 'top', 'text-margin-y': -4, padding: '20px', 'font-weight': 600 },
    'node[?isAbstract]': { 'font-style': 'italic' },
    'node[?isContext]': { 'border-style': 'dashed' },
    edge: {
      width: 1.5, 'curve-style': 'bezier', 'line-color': muted, 'target-arrow-color': muted, 'arrow-scale': 1.2, label: 'data(label)', 'text-wrap': 'wrap', 'text-max-width': '125px', 'font-size': 12, color: text,
      'text-background-color': resolveColor('--bg', '#ffffff'), 'text-background-opacity': 1, 'text-background-padding': '3px',
    },
    'edge[kind = "dependency"]': { 'line-style': 'dashed', 'target-arrow-shape': 'vee' },
    'edge[kind = "generalization"]': { 'target-arrow-shape': 'triangle', 'target-arrow-fill': 'hollow', 'arrow-scale': 1.5 },
    'node.chosen': { 'outline-color': accent, 'outline-width': 3, 'outline-offset': 3 },
    'edge.near': { 'line-color': accent, 'target-arrow-color': accent, width: 2.5 },
  };
  return Object.entries(styles).map(([selector, style]) => ({ selector, style }) as unknown as StylesheetStyle);
}

const labelOf = ({ kind, name }: SystemBox): string => (KEYWORDS[kind] ? `«${KEYWORDS[kind]}»\n${name}` : name);

interface SystemDiagramProps {
  service?: string;
  view: SystemView;
  /** Id of the element whose details are open. */
  selected?: string;
}

export default function SystemDiagram({ service, view, selected }: SystemDiagramProps) {
  const { model, error, load } = useSystemModel();
  const compact = useCompactScreen();
  const navigate = useNavigate();
  const [adding, setAdding] = useState<SystemMetaclass>();
  const { title, many, kinds, what } = VIEWS[view];

  // Read again after an edit: only draw again when something changed.
  const text = model && JSON.stringify(systemGraph(model, view, service));
  const graph = useMemo(() => (text === undefined ? undefined : (JSON.parse(text) as ReturnType<typeof systemGraph>)), [text]);
  const isTooMany = !!graph && graph.boxes.length > MAX_BOXES;
  const elements = useMemo((): ElementDefinition[] => (!graph || isTooMany ? [] : [
    ...graph.boxes.map((b) => ({ data: { ...b, label: labelOf(b) } })),
    ...graph.lines.map((l) => ({ data: { id: l.id, source: l.from, target: l.to, kind: l.kind, label: l.label ?? '' } })),
  ]), [graph, isTooMany]);

  const container = useRef<HTMLDivElement>(null);
  const refitRef = useRef<(() => void) | null>(null);
  const { cyRef, cy } = useCytoscapeInstance(container, elements, useThemedStylesheet(stylesheet), refitRef);
  const { runLayout } = useCytoscapeLayout(cyRef);

  const element = model?.elements.find((e) => e.id === selected);
  const select = useCallback((id: string | undefined) => {
    const other = model?.elements.find((e) => e.id === id);
    navigate(urlIn('diagrams', { package: service, view: other ? VIEW_OF[other.metaclass] : view, of: other?.id }), { replace: !other || VIEW_OF[other.metaclass] === view });
  }, [model, navigate, service, view]);

  const chosen = element?.id;
  const showChosen = useCallback(() => {
    if (!cy || cy.destroyed() || !chosen) return;
    const target = cy.nodes().filter((n) => n.data('element') === chosen);
    if (target.empty()) return;
    if (compact) { showAboveSheet(cy, target, 0.5); return; }
    // Out from under the details.
    const box = target.renderedBoundingBox();
    const by = { x: Math.min(0, cy.width() - PANEL_WIDTH - 24 - box.x2), y: Math.min(0, cy.height() - 24 - box.y2) };
    if (by.x || by.y) cy.panBy(by);
  }, [cy, chosen, compact]);
  refitRef.current = () => {
    if (!cy || cy.destroyed()) return;
    cy.fit(undefined, fitPadding());
    if (cy.zoom() > 1.25) { cy.zoom(1.25); cy.center(); }
    showChosen();
  };

  useEffect(() => {
    if (!cy || cy.destroyed()) return;
    cy.minZoom(0.1);
    cy.one('layoutstop', () => refitRef.current?.());
    // A phone is higher than it is wide.
    const space = spacing(compact);
    runLayout('elk', compact ? 'TB' : 'LR', {
      animate: false,
      elk: { algorithm: 'layered', 'elk.direction': compact ? 'DOWN' : 'RIGHT', 'elk.hierarchyHandling': 'INCLUDE_CHILDREN', ...space },
      nodeLayoutOptions: (n: NodeSingular) => (n.isParent() ? space : {}),
    });
  }, [cy, runLayout, compact]);

  useEffect(() => {
    if (!cy) return;
    const pick = (e: EventObject) => {
      const data = e.target === cy ? undefined : e.target.data();
      if (data?.kind !== 'Interface') select(data?.element);
    };
    cy.on('tap', 'node', pick);
    cy.on('tap', (e: EventObject) => { if (e.target === cy) pick(e); });
  }, [cy, select]);

  useEffect(() => {
    if (!cy || cy.destroyed()) return;
    cy.batch(() => {
      cy.elements().removeClass('chosen near');
      const target = cy.nodes().filter((n) => !!chosen && n.data('element') === chosen);
      target.addClass('chosen');
      target.connectedEdges().addClass('near');
    });
    showChosen();
  }, [cy, chosen, showChosen]);

  if (error) return <EmptyState kind="error" inline title="The model could not be read" message={error} action={{ label: 'Try again', onClick: () => void load() }} />;
  if (!model || !graph) return <EmptyState kind="loading" inline />;
  if (!model.canHold) {
    return <EmptyState inline title={`No ${many} in this format`} message="This project is in the earlier file format, which has no room for them. Use Convert to UML… in the project menu, at the top of the page." />;
  }

  const drawn = graph.boxes.filter((b) => !b.isFrame || b.kind !== 'Component').length;
  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-x-4 gap-y-2 flex-wrap px-3 py-2" style={{ background: 'var(--bg-raised)', borderBottom: '1px solid var(--border)', fontSize: 'var(--fs-sm)' }}>
        <label className="flex items-center gap-2 min-w-0">
          Show
          <select className="select select-bordered select-sm max-sm:h-11 min-w-0" value={chosen ?? ''} onChange={(e) => select(e.target.value || undefined)}>
            <option value="">All {many}</option>
            {[...new Map(graph.boxes.filter((b) => b.kind !== 'Interface').map((b) => [b.element, b])).values()].sort((a, b) => a.name.localeCompare(b.name))
              .map((b) => <option key={b.element} value={b.element}>{b.name} ({KIND_LABEL[b.kind as SystemMetaclass].toLowerCase()})</option>)}
          </select>
        </label>
        <span className="flex gap-2 ml-auto">
          {kinds.map((kind) => <Button key={kind} size="sm" icon="plus" className="max-sm:min-h-11" onClick={() => setAdding(kind)}>Add {KIND_LABEL[kind].toLowerCase()}</Button>)}
        </span>
      </div>
      <div className="relative flex-1 min-h-0">
        {graph.boxes.length === 0 ? (
          <EmptyState inline title={`No ${many}${service ? ` in ${service}` : ' yet'}`} message={<>{what}{service && <> <Link className="link" to={urlIn('diagrams', { view })}>Show those of the whole model</Link></>}</>} />
        ) : isTooMany ? (
          <TooMany count={graph.boxes.length} view={view} packages={model.elements.filter((e) => VIEW_OF[e.metaclass] === view).map((e) => e.package)} current={service} />
        ) : (
          <>
            <div ref={container} className="absolute inset-0" role="img" aria-label={`${title}: ${drawn} elements. The list above and the table have the same ones as text.`} />
            <DiagramViewportControl cyRef={cyRef} />
          </>
        )}
        {element && <SystemPanel key={element.id} model={model} element={element} area="diagrams" onSelect={select} onChanged={load} floating />}
      </div>
      {adding && (
        <SystemForm model={model} metaclass={adding} packageName={service} onClose={() => setAdding(undefined)} onSaved={async (id) => { await load(); setAdding(undefined); navigate(urlIn('diagrams', { package: service, view, of: id }), { replace: true }); }} />
      )}
    </div>
  );
}

function TooMany({ count, view, packages, current }: { count: number; view: SystemView; packages: string[]; current?: string }) {
  const counts = new Map<string, number>();
  packages.forEach((p) => counts.set(p, (counts.get(p) ?? 0) + 1));
  return (
    <div className="h-full overflow-y-auto p-4" style={{ fontSize: 'var(--fs-sm)' }}>
      <p className="m-0 mb-2">{count} elements are too many for one diagram. {counts.size > 1 && current === undefined ? 'Choose a package, or use the table:' : 'Use the table to find one:'}</p>
      <ul className="list-none m-0 p-0 grid gap-x-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
        <li><Link className="link inline-flex items-center min-h-7 max-sm:min-h-11" to={urlIn('tables', { view, package: current })}>Open the table</Link></li>
        {current === undefined && [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([name, n]) => (
          <li key={name}><Link className="link inline-flex items-center min-h-7 max-sm:min-h-11" to={urlIn('diagrams', { view, package: name })}>{name}</Link> <span style={{ color: 'var(--text-muted)' }}>{n}</span></li>
        ))}
      </ul>
    </div>
  );
}
