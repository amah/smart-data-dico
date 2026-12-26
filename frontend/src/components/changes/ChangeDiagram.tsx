/** What changed, drawn as one class diagram: a sign, a colour and the outline say what was added, removed or changed. */
import { useEffect, useMemo, useRef } from 'react';
import type { ElementDefinition, EventObject, StylesheetStyle } from 'cytoscape';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { useThemedStylesheet } from '../../hooks/useThemedStylesheet';
import type { ChangeNode } from '../../types/changes';
import { countsOf, pathTo, STATUS_SIGN } from '../../utils/changeTree';
import { shapesByName } from '../../utils/diagramShapes';
import { resolveColor } from '../CytoscapeGraph/cytoscapeStylesheet';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
import { fitPadding, PANEL_WIDTH } from '../CytoscapeGraph/diagramViewport';
import { umlBox } from '../CytoscapeGraph/umlBox';
import { useCytoscapeInstance } from '../CytoscapeGraph/useCytoscapeInstance';
import { useCytoscapeLayout } from '../CytoscapeGraph/useCytoscapeLayout';
import { EmptyState, Icon } from '../ui';
import ChangeTree from './ChangeTree';
import { changeGraph, type ChangeBox } from './changeGraph';

/** More boxes than this can't be read on one diagram: a package is chosen first. */
const MAX_BOXES = 80;
const NO_SHAPES = shapesByName();
const TOKENS = { added: '--success', removed: '--danger', changed: '--warning', moved: '--accent', unchanged: '--text-muted' };

function stylesheet(): StylesheetStyle[] {
  const text = resolveColor('--text', '#1f2937');
  const colors = { text, line: resolveColor('--border-strong', '#999999'), background: resolveColor('--bg-raised', '#ffffff') };
  const accent = resolveColor('--accent', '#4f46e5');
  const cache = new Map<string, ReturnType<typeof umlBox>>();
  const boxOf = (n: { data: () => ChangeBox & { label: string } }) => {
    const { label, rows } = n.data();
    const key = JSON.stringify([label, rows]);
    let box = cache.get(key);
    if (!box) cache.set(key, (box = umlBox(label, rows.length > 0 ? [rows] : undefined, {}, NO_SHAPES, colors)));
    return box;
  };
  const of = (get: (box: ReturnType<typeof umlBox>) => unknown) => (n: never) => get(boxOf(n));
  const styles: Record<string, object> = {
    node: { color: text, 'font-size': 13, 'text-wrap': 'wrap', label: 'data(label)' },
    'node[!isPackage]': {
      shape: 'rectangle', width: of((b) => b.width), height: of((b) => b.height), 'text-valign': of((b) => b.valign), 'text-margin-y': of((b) => b.marginY),
      'background-color': colors.background, 'background-image': of((b) => b.image ?? 'none'), 'background-width': '100%', 'background-height': '100%',
      'border-width': 2, 'border-color': resolveColor('--text-muted', '#777777'),
    },
    'node[?isPackage]': {
      shape: 'rectangle', 'background-color': resolveColor('--bg-subtle', '#f5f5f5'), 'border-width': 1, 'border-color': colors.line, 'text-valign': 'top', 'text-margin-y': -4, padding: '18px', 'font-weight': 600,
    },
    'node[?isContext]': { 'border-width': 1 },
    edge: {
      width: 3, 'curve-style': 'bezier', label: 'data(label)', 'text-wrap': 'wrap', 'font-size': 12, color: text,
      'text-background-color': resolveColor('--bg', '#ffffff'), 'text-background-opacity': 1, 'text-background-padding': '3px',
    },
    'edge[kind != "association"]': { 'target-arrow-shape': 'triangle', 'target-arrow-fill': 'hollow', 'arrow-scale': 1.4 },
  };
  for (const [status, token] of Object.entries(TOKENS)) {
    const color = resolveColor(token, '#777777');
    if (status !== 'unchanged') styles[`node[!isPackage][status="${status}"]`] = { 'border-color': color, 'border-width': 3 };
    styles[`edge[status="${status}"]`] = { 'line-color': color, 'target-arrow-color': color };
  }
  styles['node[!isPackage][status="removed"]'] = { ...styles['node[!isPackage][status="removed"]'], 'border-style': 'dashed' };
  styles['edge[status="removed"], edge[kind="realization"]'] = { 'line-style': 'dashed' };
  styles['node.chosen'] = { 'outline-color': accent, 'outline-width': 3, 'outline-offset': 3 };
  styles['edge.chosen'] = { width: 5 };
  return Object.entries(styles).map(([selector, style]) => ({ selector, style }) as unknown as StylesheetStyle);
}

interface ChangeDiagramProps {
  nodes: ChangeNode[];
  chosen?: string;
  onChoose: (key: string | undefined) => void;
  onPackage: (name: string) => void;
}

export default function ChangeDiagram({ nodes, chosen, onChoose, onPackage }: ChangeDiagramProps) {
  const graph = useMemo(() => changeGraph(nodes), [nodes]);
  const isTooMany = graph.boxes.length > MAX_BOXES;
  const compact = useCompactScreen();
  const elements = useMemo((): ElementDefinition[] => (isTooMany ? [] : [
    ...[...new Set(graph.boxes.map((b) => b.package))].map((name) => ({ data: { id: `in ${name}`, label: name, isPackage: true } })),
    ...graph.boxes.map((b) => {
      const sign = b.status === 'unchanged' ? '' : `${STATUS_SIGN[b.status]} `;
      return { data: { ...b, id: b.key, parent: `in ${b.package}`, label: `${b.keyword ? `«${b.keyword}»\n` : ''}${sign}${b.name}` } };
    }),
    ...graph.lines.map((l) => ({ data: { ...l, id: `line ${l.key}`, source: l.from, target: l.to } })),
  ]), [graph, isTooMany]);

  const container = useRef<HTMLDivElement>(null);
  const refitRef = useRef<(() => void) | null>(null);
  const { cyRef, cy } = useCytoscapeInstance(container, elements, useThemedStylesheet(stylesheet), refitRef);
  const { runLayout } = useCytoscapeLayout(cyRef);

  const path = chosen ? pathTo(nodes, chosen) : [];
  // Details are about the class or association around what is chosen.
  const shown = path[1] ?? path[0];
  const hasDetails = !!shown;

  refitRef.current = () => {
    if (!cy || cy.destroyed()) return;
    cy.fit(undefined, fitPadding());
    if (cy.zoom() > 1.25) { cy.zoom(1.25); cy.center(); }
    const target = cy.elements('.chosen');
    if (target.empty()) return;
    // Out from under the details.
    const box = target.renderedBoundingBox();
    const by = { x: Math.min(0, cy.width() - (compact ? 0 : PANEL_WIDTH) - 24 - box.x2), y: Math.min(0, cy.height() * (compact ? 0.5 : 1) - 24 - box.y2) };
    if (by.x || by.y) cy.panBy(by);
  };

  useEffect(() => {
    if (!cy || cy.destroyed()) return;
    cy.minZoom(0.1);
    cy.one('layoutstop', () => refitRef.current?.());
    runLayout('fcose', 'TB', { animate: false, randomize: true, quality: 'proof', idealEdgeLength: 80 });
  }, [cy, runLayout]);

  useEffect(() => {
    if (!cy) return;
    const pick = (e: EventObject) => {
      const data = e.target === cy ? undefined : e.target.data();
      onChoose(data && !data.isPackage && !data.isContext ? data.key.split(' generalization ')[0].split(' realization ')[0] : undefined);
    };
    cy.on('tap', pick);
    return () => { cy.off('tap', pick); };
  }, [cy, onChoose]);

  const shownKey = shown?.key;
  useEffect(() => {
    if (!cy || cy.destroyed()) return;
    cy.elements().removeClass('chosen');
    if (!shownKey) return;
    cy.elements().filter((e) => e.data('key') === shownKey).addClass('chosen');
    const box = cy.elements('.chosen').renderedBoundingBox();
    if (cy.elements('.chosen').nonempty() && box.x2 > cy.width() - (compact ? 0 : PANEL_WIDTH)) refitRef.current?.();
  }, [cy, shownKey, compact]);

  if (isTooMany) {
    return (
      <div style={{ padding: 16, fontSize: 'var(--fs-md)' }}>
        <p style={{ margin: '0 0 8px' }}>{graph.boxes.length} classes are too many for one diagram. Choose a package:</p>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '2px 16px' }}>
          {nodes.filter((n) => n.metaclass === 'Package').map((n) => (
            <li key={n.key}>
              <button type="button" className="link min-h-[28px] max-sm:min-h-[44px]" onClick={() => onPackage(n.name)}>{n.name}</button>
              {' '}<span style={{ color: 'var(--text-muted)' }}>{countsOf([n]).total} changes</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const others = countsOf(graph.others).total;
  return (
    <div className="change-diagram h-full flex flex-col">
      <p className="flex flex-wrap gap-x-4 gap-y-1" style={{ margin: 0, padding: '6px 12px', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
        <span>+ added, − removed, ~ changed. Only what changed is drawn; plain boxes are what it leads to.</span>
        {others > 0 && <span>{others} {others === 1 ? 'change is' : 'changes are'} not in the diagram, about cases, rules, events or the whole project. The list has them.</span>}
      </p>
      {graph.boxes.length === 0
        ? <EmptyState inline title="Nothing to draw" message="No class or association changed. The list has the other changes." />
        : (
          <div className="relative flex-1 min-h-0">
            <div ref={container} className="absolute inset-0" role="img" aria-label={`Diagram of ${graph.boxes.length} classes. The list has the same changes as text.`} />
            <DiagramViewportControl cyRef={cyRef} />
            {hasDetails && (
              <aside
                aria-label={`What changed in ${shown.name}`}
                className={`absolute z-40 overflow-y-auto p-3 ${compact ? 'inset-x-0 bottom-0 h-1/2 rounded-t-2xl' : 'right-0 inset-y-0 w-80'}`}
                style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}
              >
                <button type="button" className="btn btn-ghost btn-xs btn-square float-right max-sm:h-11 max-sm:w-11" aria-label="Close details" onClick={() => onChoose(undefined)}>
                  <Icon name="close" size={14} />
                </button>
                <ChangeTree key={shown.key} nodes={[shown]} open />
              </aside>
            )}
          </div>
        )}
    </div>
  );
}
