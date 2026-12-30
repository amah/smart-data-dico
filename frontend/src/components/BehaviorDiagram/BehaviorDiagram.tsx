/**
 * Draws an activity or a state machine in UML notation, in a frame headed
 * `act` or `stm`. Only for looking at: it is edited in the entity's tabs.
 */
import { useEffect, useMemo, useState } from 'react';
import { Diagram, type DiagramEvent, type DiagramView, type Look } from '../../diagram';
import { fitPadding } from '../CytoscapeGraph/diagramViewport';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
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

const TEXT = 'var(--text)';
const BOX = 'var(--bg-raised)';
const LINE = 'var(--text-muted)';
const ACCENT = 'var(--accent)';

const LOOKS: Look[] = [
  {
    for: 'box',
    look: {
      label: (n) => n.label, width: (n) => n.width, height: (n) => n.height, shape: 'round-rectangle', labelAt: 'center', labelWidth: 170, breakWords: true,
      fontSize: 11, fontFamily: 'monospace', textColor: TEXT, fill: BOX, borderWidth: 1.5, border: LINE,
    },
  },
  { for: 'box', when: { symbol: 'initial' }, look: { shape: 'ellipse', fill: TEXT, borderWidth: 0 } },
  { for: 'box', when: { symbol: 'final' }, look: { shape: 'target', fill: BOX, border: TEXT, labelAt: 'bottom', labelY: 5 } },
  { for: 'box', when: { symbol: 'decision' }, look: { shape: 'diamond' } },
  { for: 'box', when: { symbol: 'bend' }, look: { shape: 'ellipse', fill: LINE, borderWidth: 0 } },
  { for: 'box', when: { symbol: 'send' }, look: { shape: 'polygon', points: [-1, -1, 0.8, -1, 1, 0, 0.8, 1, -1, 1], labelX: -5 } },
  { for: 'box', when: { symbol: 'accept' }, look: { shape: 'polygon', points: [-1, -1, 1, -1, 1, 1, -1, 1, -0.8, 0], labelX: 5 } },
  { for: 'box', when: { symbol: 'composite' }, look: { fillOpacity: 0.35, labelAt: 'top', labelY: 18, padding: 26, fontWeight: 'bold' } },
  { for: 'box', when: { opens: true }, look: { textColor: ACCENT, border: ACCENT } },
  {
    for: 'line',
    look: {
      label: (e) => e.label, lineWidth: 1.5, line: LINE, endArrow: 'open', arrowSize: 1.1, fontSize: 10, textColor: TEXT, labelWidth: 150,
      labelBack: 'var(--bg)', labelBackOpacity: 0.92, labelBackPadding: 2, loopAt: 'left',
    },
  },
  { for: 'line', when: { plain: true }, look: { endArrow: 'none' } },
];

/** Room for the text on the lines, which the layout doesn't know about. */
function gap(labels: string[], down: boolean): number {
  if (down) return labels.some(Boolean) ? 72 : 40;
  const longest = Math.max(0, ...labels.flatMap((l) => l.split('\n')).map((l) => l.length));
  return Math.max(44, Math.min(150, longest * 5.6) + 40);
}

export function BehaviorDiagram({ behavior, owner, height, hasActivity, onOpenActivity }: BehaviorDiagramProps) {
  const graph = useMemo(
    () => (behavior.kind === 'activity' ? activityGraph(behavior.operation, hasActivity) : stateMachineGraph(behavior.machine)),
    [behavior, hasActivity],
  );
  const elements = useMemo(() => toElements(graph), [graph]);
  const [view, setView] = useState<DiagramView | null>(null);

  useEffect(() => {
    if (!view || view.isGone) return;
    // Activities are long, so they run down the page where there is one.
    const down = behavior.kind === 'activity' && height === undefined;
    view.arrange({
      by: 'layers', with: 'elk', animate: false, direction: down ? 'TB' : 'LR', layerGap: gap(graph.edges.map((e) => e.label), down),
      // Side by side, the conditions of a decision need room for their text.
      boxGap: down ? 180 : 46,
      // Transitions can leave a state that holds others.
      acrossGroups: true,
    });
  }, [view, graph, behavior.kind, height]);

  useEffect(() => {
    if (!view || !onOpenActivity) return;
    const pointer = (cursor: string) => ({ box }: DiagramEvent) => { if (box?.item.opens) view.element.style.cursor = cursor; };
    const off = [view.on('tap', ({ box }) => { if (box?.item.opens) onOpenActivity(box.item.opens); }), view.on('over', pointer('pointer')), view.on('out', pointer(''))];
    return () => off.forEach((stop) => stop());
  }, [view, onOpenActivity]);

  const activity = behavior.kind === 'activity';
  const title = [owner, activity ? operationText(behavior.operation) : behavior.machine.name].filter(Boolean).join('::');
  const isEmpty = activity ? !behavior.operation.method?.length : behavior.machine.subvertices.every((v) => v.metaclass === 'Pseudostate');

  return (
    <DiagramFrame kind={activity ? 'act' : 'stm'} title={title} height={height}>
      {/* Below the heading, so that it covers nothing. */}
      <Diagram items={elements} looks={LOOKS} onView={setView} padding={fitPadding} className="absolute inset-x-0 bottom-0 top-7" />
      {isEmpty ? (
        <p className="absolute inset-0 m-0 flex items-center justify-center" style={{ background: 'var(--bg)', color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
          {activity ? 'This operation has no steps yet' : 'This state machine has no states yet'}
        </p>
      ) : (
        <DiagramViewportControl view={view} />
      )}
    </DiagramFrame>
  );
}
