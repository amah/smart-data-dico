/**
 * Draws an activity or a state machine in UML notation, in a frame headed
 * `act` or `stm`. Only for looking at: it is edited in the entity's tabs.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StylesheetStyle } from 'cytoscape';
import { resolveColor } from '../CytoscapeGraph/cytoscapeStylesheet';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
import { useCytoscapeInstance } from '../CytoscapeGraph/useCytoscapeInstance';
import { useCytoscapeLayout } from '../CytoscapeGraph/useCytoscapeLayout';
import type { UmlOperation, UmlStateMachine } from '../../types/uml';
import { operationText } from '../../utils/umlElement';
import { activityGraph } from './activityGraph';
import { toElements } from './behaviorGraph';
import { DiagramFrame } from './DiagramFrame';
import { stateMachineGraph } from './stateMachineGraph';

export type Behavior = { kind: 'activity'; operation: UmlOperation } | { kind: 'state-machine'; machine: UmlStateMachine };

interface BehaviorDiagramProps {
  behavior: Behavior;
  /** Class it belongs to, for the heading. */
  owner?: string;
  /** Pixels, or the height of the container when left out. */
  height?: number;
  /** Which operations have an activity to open, and what to do when one is clicked. */
  hasActivity?: (operationId: string) => boolean;
  onOpenActivity?: (operationId: string) => void;
}

function stylesheet(): StylesheetStyle[] {
  const text = resolveColor('--text', '#1f2937');
  const box = resolveColor('--bg-raised', '#ffffff');
  const line = resolveColor('--text-muted', '#6b7280');
  const accent = resolveColor('--accent', '#4f46e5');
  const styles = {
    node: {
      label: 'data(label)', width: 'data(width)', height: 'data(height)', shape: 'round-rectangle',
      'text-valign': 'center', 'text-halign': 'center', 'text-wrap': 'wrap', 'text-max-width': '170px', 'text-overflow-wrap': 'anywhere',
      'font-size': 11, 'font-family': 'monospace', color: text,
      'background-color': box, 'border-width': 1.5, 'border-color': line,
    },
    'node[symbol = "initial"]': { shape: 'ellipse', 'background-color': text, 'border-width': 0 },
    // A dot inside a ring. The gradient is twice as wide as the symbol.
    'node[symbol = "final"]': {
      shape: 'ellipse', 'border-color': text, 'background-fill': 'radial-gradient',
      'background-gradient-stop-colors': `${text} ${text} ${box} ${box}`, 'background-gradient-stop-positions': '0% 28% 31% 100%',
      'text-valign': 'bottom', 'text-margin-y': 5,
    },
    'node[symbol = "decision"]': { shape: 'diamond' },
    'node[symbol = "bend"]': { shape: 'ellipse', 'background-color': line, 'border-width': 0 },
    'node[symbol = "send"]': { shape: 'polygon', 'shape-polygon-points': '-1 -1 0.8 -1 1 0 0.8 1 -1 1', 'text-margin-x': -5 },
    'node[symbol = "accept"]': { shape: 'polygon', 'shape-polygon-points': '-1 -1 1 -1 1 1 -1 1 -0.8 0', 'text-margin-x': 5 },
    'node[symbol = "composite"]': {
      'background-opacity': 0.35, 'text-valign': 'top', 'text-margin-y': 18, padding: '26px', 'font-weight': 'bold',
    },
    'node[opens]': { color: accent, 'border-color': accent },
    edge: {
      label: 'data(label)', width: 1.5, 'line-color': line, 'curve-style': 'bezier',
      'target-arrow-shape': 'vee', 'target-arrow-color': line, 'arrow-scale': 1.1,
      'font-size': 10, color: text, 'text-wrap': 'wrap', 'text-max-width': '150px',
      'text-background-color': resolveColor('--bg', '#ffffff'), 'text-background-opacity': 0.92, 'text-background-padding': '2px',
    },
    'edge[plain]': { 'target-arrow-shape': 'none' },
  };
  return Object.entries(styles).map(([selector, style]) => ({ selector, style }) as StylesheetStyle);
}

/** Rebuilt when the theme changes, because a canvas can't use CSS variables. */
function useStylesheet(): StylesheetStyle[] {
  const [styles, setStyles] = useState(stylesheet);
  useEffect(() => {
    const observer = new MutationObserver(() => setStyles(stylesheet()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return styles;
}

const LAYOUT = {
  algorithm: 'layered',
  // Transitions can leave a state that holds others.
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.spacing.nodeNode': 46,
};
/** Room for the text on the lines, which the layout doesn't know about. */
function gap(labels: string[], down: boolean): number {
  if (down) return labels.some(Boolean) ? 72 : 40;
  const longest = Math.max(0, ...labels.flatMap((l) => l.split('\n')).map((l) => l.length));
  return Math.max(44, Math.min(150, longest * 5.6) + 40);
}

export function BehaviorDiagram({ behavior, owner, height, hasActivity, onOpenActivity }: BehaviorDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graph = useMemo(
    () => (behavior.kind === 'activity' ? activityGraph(behavior.operation, hasActivity) : stateMachineGraph(behavior.machine)),
    [behavior, hasActivity],
  );
  const elements = useMemo(() => toElements(graph), [graph]);
  const { cyRef, cy } = useCytoscapeInstance(containerRef, elements, useStylesheet());
  const { runLayout } = useCytoscapeLayout(cyRef);

  useEffect(() => {
    if (!cy || cy.destroyed()) return;
    // Activities are long, so they run down the page where there is one.
    const down = behavior.kind === 'activity' && height === undefined;
    const between = { 'elk.layered.spacing.nodeNodeBetweenLayers': gap(graph.edges.map((e) => e.label), down) };
    runLayout('elk', down ? 'TB' : 'LR', {
      animate: false,
      // Side by side, the conditions of a decision need room for their text.
      elk: { ...LAYOUT, ...between, 'elk.direction': down ? 'DOWN' : 'RIGHT', ...(down && { 'elk.spacing.nodeNode': 180 }) },
      // States inside another one are laid out with options of their own.
      nodeLayoutOptions: () => between,
    });
  }, [cy, graph, behavior.kind, height, runLayout]);

  useEffect(() => {
    if (!cy || !onOpenActivity) return;
    const open = (e: { target: { data: (key: string) => string } }) => onOpenActivity(e.target.data('opens'));
    const pointer = (cursor: string) => () => { if (containerRef.current) containerRef.current.style.cursor = cursor; };
    cy.on('tap', 'node[opens]', open as never);
    cy.on('mouseover', 'node[opens]', pointer('pointer'));
    cy.on('mouseout', 'node[opens]', pointer(''));
  }, [cy, onOpenActivity]);

  const activity = behavior.kind === 'activity';
  const title = [owner, activity ? operationText(behavior.operation) : behavior.machine.name].filter(Boolean).join('::');
  const isEmpty = activity ? !behavior.operation.method?.length : behavior.machine.subvertices.every((v) => v.metaclass === 'Pseudostate');

  return (
    <DiagramFrame kind={activity ? 'act' : 'stm'} title={title} height={height}>
      {/* Below the heading, so that it covers nothing. */}
      <div ref={containerRef} className="absolute inset-x-0 bottom-0 top-7" />
      {isEmpty ? (
        <p className="absolute inset-0 m-0 flex items-center justify-center" style={{ background: 'var(--bg)', color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
          {activity ? 'This operation has no steps yet' : 'This state machine has no states yet'}
        </p>
      ) : (
        <DiagramViewportControl cyRef={cyRef} />
      )}
    </DiagramFrame>
  );
}
