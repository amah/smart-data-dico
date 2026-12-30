/**
 * SagaDiagram — package-scoped CQRS orchestration / process map (#201 Phase 3).
 *
 * Graphs every action + referenced event in a package into the end-to-end
 * command → events → reactions flow (see {@link actionsToSagaGraph}), rendered
 * with a left-to-right dagre layout. Action nodes
 * are coloured by CQRS classification (command / query / unclassified) and
 * internal actions are dashed; events render as markers. A legend lets you
 * filter commands vs queries. Modeling-only — nothing is executed.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Diagram, type BoxLook, type DiagramItem, type DiagramView, type Look } from '../../../../diagram';
import { fitPadding } from '../../../../components/CytoscapeGraph/diagramViewport';
import type { Action, Event, ActionKind } from '../../../../types';
import { useAnswer } from '../../../../model/hooks';
import { actionsToSagaGraph, type SagaGraph } from './actionsToSagaGraph';

interface SagaDiagramProps {
  /** Package whose actions + events are graphed. */
  service?: string;
}

/** Which action classifications are currently hidden. */
type Hidden = Partial<Record<'command' | 'query' | 'unclassified', boolean>>;

// ── Pure element building (unit-testable) ──────────────────────────────────────

const classOf = (n: { actionKind?: ActionKind }): 'command' | 'query' | 'unclassified' =>
  n.actionKind ?? 'unclassified';

/**
 * Map a {@link SagaGraph} to the boxes and lines of a diagram, applying the visibility filter:
 * hidden action classes are dropped along with their incident edges, and events
 * left with no edges are dropped too (keeps the canvas focused).
 */
export function sagaGraphToElements(graph: SagaGraph, hidden: Hidden = {}): DiagramItem[] {
  const keptActionIds = new Set(
    graph.nodes
      .filter((n) => n.type === 'action' && !hidden[classOf(n)])
      .map((n) => n.id),
  );

  const edges = graph.edges.filter(
    (e) =>
      (graph.nodes.find((n) => n.id === e.source)?.type !== 'action' || keptActionIds.has(e.source)) &&
      (graph.nodes.find((n) => n.id === e.target)?.type !== 'action' || keptActionIds.has(e.target)),
  );

  // The process canvas is about modeled orchestration. Drop every isolated
  // node (including actions with only assign/callExternal steps) so unrelated
  // components do not consume layout space and scatter the connected flows.
  const connectedNodeIds = new Set<string>();
  for (const e of edges) {
    connectedNodeIds.add(e.source);
    connectedNodeIds.add(e.target);
  }

  const nodeEls: DiagramItem[] = graph.nodes
    .filter((n) => connectedNodeIds.has(n.id))
    .map((n) => ({
      id: n.id,
      nodeType: n.type,
      cls: n.type === 'action' ? classOf(n) : 'event',
      internal: !!n.internal,
      label: n.label,
    }));

  const edgeEls: DiagramItem[] = edges.map((e) => ({ id: e.id, source: e.source, target: e.target, kind: e.kind, label: e.kind }));

  return [...nodeEls, ...edgeEls];
}

// ── Theme tokens ─────────────────────────────────────────────────────────

const CLASS_TOKEN: Record<string, string> = {
  command: '--accent',
  query: '--query',
  unclassified: '--text-subtle',
  event: '--success',
};

const colorOfClass = (cls: string) => `var(${CLASS_TOKEN[cls]})`;
const tinted = (cls: string): BoxLook => ({ border: colorOfClass(cls), fill: colorOfClass(cls), fillOpacity: 0.14 });

const LOOKS: Look[] = [
  {
    for: 'box',
    look: { label: (n) => n.label, labelAt: 'center', labelWidth: 140, fontSize: 12, fontFamily: 'monospace', textColor: 'var(--text)', fill: 'var(--bg-raised)', borderWidth: 2, width: 150, height: 44, shape: 'roundrectangle' },
  },
  { for: 'box', when: { nodeType: 'event' }, look: { ...tinted('event'), shape: 'tag', width: 130, height: 40 } },
  { for: 'box', when: { internal: true }, look: { borderStyle: 'dashed' } },
  {
    for: 'line',
    look: {
      lineWidth: 1.5, line: 'var(--border)', endArrow: 'triangle-filled', arrowSize: 1.1, label: (e) => e.label, fontSize: 9, italic: true, textColor: 'var(--text)',
      labelBack: 'var(--bg-raised)', labelBackOpacity: 0.9, labelBackPadding: 2,
    },
  },
  // react edges (event → action) read as reactions: dashed, success-tinted.
  { for: 'line', when: { kind: 'react' }, look: { lineStyle: 'dashed', line: colorOfClass('event') } },
  // invoke edges (action → action) read as orchestration: accent.
  { for: 'line', when: { kind: 'invoke' }, look: { line: colorOfClass('command') } },
  ...['command', 'query', 'unclassified'].map((cls): Look => ({ for: 'box', when: { cls }, look: tinted(cls) })),
];

// ── Legend + filter ────────────────────────────────────────────────────────────

const LEGEND: { cls: 'command' | 'query' | 'unclassified' | 'event'; label: string; filterable: boolean }[] = [
  { cls: 'command', label: 'Command', filterable: true },
  { cls: 'query', label: 'Query', filterable: true },
  { cls: 'unclassified', label: 'Unclassified', filterable: true },
  { cls: 'event', label: 'Event', filterable: false },
];

function SagaLegend({ hidden, onToggle }: { hidden: Hidden; onToggle: (c: 'command' | 'query' | 'unclassified') => void }) {
  return (
    <div
      style={{
        position: 'absolute', bottom: 8, left: 8, display: 'flex', flexWrap: 'wrap', gap: 8,
        padding: '4px 8px', background: 'var(--bg-raised)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius-sm)', maxWidth: 'calc(100% - 16px)',
      }}
    >
      {LEGEND.map(({ cls, label, filterable }) => {
        const isHidden = filterable && hidden[cls as 'command' | 'query' | 'unclassified'];
        return (
          <button
            key={cls}
            onClick={filterable ? () => onToggle(cls as 'command' | 'query' | 'unclassified') : undefined}
            disabled={!filterable}
            title={filterable ? 'Toggle visibility' : undefined}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none',
              cursor: filterable ? 'pointer' : 'default', padding: 0, opacity: isHidden ? 0.4 : 1,
            }}
          >
            <span
              style={{
                width: 10, height: 10, borderRadius: cls === 'event' ? 1 : 2,
                border: `2px solid var(${CLASS_TOKEN[cls]})`, background: `color-mix(in srgb, var(${CLASS_TOKEN[cls]}) 14%, transparent)`,
                display: 'inline-block', textDecoration: isHidden ? 'line-through' : 'none',
              }}
            />
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', textDecoration: isHidden ? 'line-through' : 'none' }}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ── Component ────────────────────────────────────────────────────────────────

const NO_ACTIONS: Action[] = [];
const NO_EVENTS: Event[] = [];

export function SagaDiagram({ service }: SagaDiagramProps) {
  const { answer: actions = NO_ACTIONS, refusal: noActions } = useAnswer('actions.ofPackage', service ? [service] : undefined);
  const { answer: events = NO_EVENTS, refusal: noEvents } = useAnswer('events.all', service ? [service] : undefined);
  const loading = !!service && ((actions === NO_ACTIONS && !noActions) || (events === NO_EVENTS && !noEvents));
  const [hidden, setHidden] = useState<Hidden>({});

  const graph = useMemo(() => actionsToSagaGraph(actions, events), [actions, events]);
  const elements = useMemo(() => sagaGraphToElements(graph, hidden), [graph, hidden]);
  const [view, setView] = useState<DiagramView | null>(null);

  // From left to right, once it has been drawn.
  useEffect(() => {
    if (!view || view.isGone) return;
    const timer = setTimeout(() => {
      if (!view.isGone) view.arrange({ by: 'layers', direction: 'LR' });
    }, 50);
    return () => clearTimeout(timer);
  }, [view]);

  const toggle = useCallback(
    (c: 'command' | 'query' | 'unclassified') => setHidden((h) => ({ ...h, [c]: !h[c] })),
    [],
  );

  const isEmpty = !loading && elements.length === 0;

  return (
    <div style={{ position: 'relative', height: '100%', width: '100%' }}>
      <Diagram items={elements} looks={LOOKS} onView={setView} padding={fitPadding} style={{ width: '100%', height: '100%' }} />
      {isEmpty && (
        <div
          style={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', fontStyle: 'italic', pointerEvents: 'none', textAlign: 'center', padding: 24,
          }}
        >
          {service
            ? 'No actions or events to graph in this package. Add actions with invoke/emit/wait steps to see the process map.'
            : 'Open a package to see its process / saga map.'}
        </div>
      )}
      {!isEmpty && <SagaLegend hidden={hidden} onToggle={toggle} />}
    </div>
  );
}
