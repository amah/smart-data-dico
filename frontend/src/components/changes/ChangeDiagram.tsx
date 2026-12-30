/** What changed, drawn as one class diagram: a sign, a colour and the outline say what was added, removed or changed. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Diagram, type DiagramItem, type DiagramView, type Look } from '../../diagram';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import type { ChangeNode } from '../../types/changes';
import { countsOf, pathTo, STATUS_SIGN } from '../../utils/changeTree';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
import { fitPadding, PANEL_WIDTH, uncover } from '../CytoscapeGraph/diagramViewport';
import { EmptyState, Icon } from '../ui';
import ChangeTree from './ChangeTree';
import { changeGraph } from './changeGraph';

/** More boxes than this can't be read on one diagram: a package is chosen first. */
const MAX_BOXES = 80;
const TOKENS = { added: '--success', removed: '--danger', changed: '--warning', moved: '--accent', unchanged: '--text-muted' };

const TEXT = 'var(--text)';

const LOOKS: Look[] = [
  { for: 'box', look: { textColor: TEXT, fontSize: 13, labelWidth: Infinity, label: (n) => n.label } },
  {
    for: 'box', when: { isPackage: false },
    look: {
      uml: { label: (n) => n.label, rows: ({ rows }) => (rows.length > 0 ? [rows] : undefined), text: TEXT, line: 'var(--border-strong)', background: 'var(--bg-raised)' },
      fill: 'var(--bg-raised)', borderWidth: 2, border: 'var(--text-muted)',
    },
  },
  { for: 'box', when: { isPackage: true }, look: { shape: 'rectangle', fill: 'var(--bg-subtle)', borderWidth: 1, border: 'var(--border-strong)', labelAt: 'top', labelY: -4, padding: 18, fontWeight: 600 } },
  { for: 'box', when: { isContext: true }, look: { borderWidth: 1 } },
  { for: 'line', look: { lineWidth: 3, label: (e) => e.label, labelWidth: Infinity, fontSize: 12, textColor: TEXT, labelBack: 'var(--bg)', labelBackOpacity: 1, labelBackPadding: 3 } },
  { for: 'line', when: { kind: { not: 'association' } }, look: { endArrow: 'triangle', arrowSize: 1.4 } },
  ...Object.entries(TOKENS).flatMap(([status, token]): Look[] => [
    ...(status === 'unchanged' ? [] : [{ for: 'box' as const, when: { isPackage: false, status }, look: { border: `var(${token})`, borderWidth: 3 } }]),
    { for: 'line', when: { status }, look: { line: `var(${token})` } },
  ]),
  { for: 'box', when: { isPackage: false, status: 'removed' }, look: { borderStyle: 'dashed' } },
  { for: 'line', when: [{ status: 'removed' }, { kind: 'realization' }], look: { lineStyle: 'dashed' } },
  { for: 'box', marked: 'chosen', look: { outline: 'var(--accent)', outlineWidth: 3, outlineOffset: 3 } },
  { for: 'line', marked: 'chosen', look: { lineWidth: 5 } },
];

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
  const elements = useMemo((): DiagramItem[] => (isTooMany ? [] : [
    ...[...new Set(graph.boxes.map((b) => b.package))].map((name) => ({ id: `in ${name}`, label: name, isPackage: true })),
    ...graph.boxes.map((b) => {
      const sign = b.status === 'unchanged' ? '' : `${STATUS_SIGN[b.status]} `;
      return { ...b, id: b.key, parent: `in ${b.package}`, label: `${b.keyword ? `«${b.keyword}»\n` : ''}${sign}${b.name}` };
    }),
    ...graph.lines.map((l) => ({ ...l, id: `line ${l.key}`, source: l.from, target: l.to })),
  ]), [graph, isTooMany]);

  const [view, setView] = useState<DiagramView | null>(null);

  const path = chosen ? pathTo(nodes, chosen) : [];
  // Details are about the class or association around what is chosen.
  const shown = path[1] ?? path[0];
  const hasDetails = !!shown;

  const refit = useCallback(() => {
    if (!view || view.isGone) return;
    view.fit(undefined, { maxZoom: 1.25 });
    uncover(view, view.marked('chosen'), { compact });
  }, [view, compact]);
  const latestRefit = useRef(refit);
  latestRefit.current = refit;

  useEffect(() => {
    if (!view || view.isGone) return;
    view.minZoom = 0.1;
    const off = view.onArranged(() => latestRefit.current(), { once: true });
    view.arrange({ by: 'force', animate: false, randomize: true, careful: true, lineLength: 80 });
    return off;
  }, [view]);

  useEffect(() => {
    if (!view) return;
    return view.on('tap', ({ box, line }) => {
      const item = (box ?? line)?.item;
      onChoose(item && !item.isPackage && !item.isContext ? item.key.split(' generalization ')[0].split(' realization ')[0] : undefined);
    });
  }, [view, onChoose]);

  const shownKey = shown?.key;
  useEffect(() => {
    if (!view || view.isGone) return;
    const target = shownKey ? [...view.boxes(), ...view.lines()].filter((e) => e.item.key === shownKey).map((e) => e.id) : [];
    view.mark('chosen', target);
    if (target.length > 0 && view.bounds(target, true).x2 > view.size.width - (compact ? 0 : PANEL_WIDTH)) latestRefit.current();
  }, [view, shownKey, compact]);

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
            <Diagram items={elements} looks={LOOKS} onView={setView} onResize={refit} padding={fitPadding} className="absolute inset-0" role="img" aria-label={`Diagram of ${graph.boxes.length} classes. The list has the same changes as text.`} />
            <DiagramViewportControl view={view} />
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
