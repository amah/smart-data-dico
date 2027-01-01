/** Use case, component and deployment diagrams (UML), of a package or of the whole model. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Only } from '../../hooks/useCanEdit';
import { Link, useNavigate } from '../../navigation';
import { Diagram, type BoxLook, type DiagramItem, type DiagramView, type Look, type UmlLook } from '../../diagram';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { useSystemModel } from '../../hooks/useSystemModel';
import type { SystemMetaclass } from '../../types/system';
import { urlIn, type SystemView } from '../../utils/areas';
import { KIND_LABEL, VIEW_OF, VIEWS } from '../../utils/system';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
import { fitPadding, showAboveSheet, uncover } from '../CytoscapeGraph/diagramViewport';
import { AddMenu, EmptyState, HeaderSelect, HeaderTools } from '../ui';
import SystemForm from './SystemForm';
import SystemPanel from './SystemPanel';
import { systemGraph, type SystemBox } from './systemGraph';

/** More than this can't be read on one diagram: a package is chosen first. */
const MAX_BOXES = 150;
const LOOKS: Record<SystemBox['kind'], UmlLook> = {
  Actor: { shape: 'actor' }, UseCase: { shape: 'ellipse' }, Component: { icon: 'component' }, Artifact: { icon: 'artifact' },
  Node: { icon: 'node' }, Device: { icon: 'node' }, ExecutionEnvironment: { icon: 'node' }, Interface: {},
};
const KEYWORDS: Partial<Record<SystemBox['kind'], string>> = { Component: 'component', Artifact: 'artifact', Device: 'device', ExecutionEnvironment: 'executionEnvironment' };

const TEXT = 'var(--text)';
const LINE = 'var(--text-muted)';
const BACK = 'var(--bg-raised)';
const ACCENT = 'var(--accent)';
const OUTLINED: BoxLook = { fill: BACK, border: LINE, borderWidth: 1.5 };

const SYSTEM_LOOKS: Look[] = [
  { for: 'box', look: { label: (n) => n.label, textColor: TEXT, fontSize: 13, labelWidth: Infinity, labelAt: 'center' } },
  { for: 'box', when: { isFrame: false, kind: { not: 'Interface' } }, look: { ...OUTLINED, uml: { label: (n) => n.label, look: (n) => LOOKS[n.kind as SystemBox['kind']], text: TEXT, line: LINE, background: BACK } } },
  // A provided interface: UML's lollipop.
  { for: 'box', when: { kind: 'Interface' }, look: { ...OUTLINED, shape: 'ellipse', width: 18, height: 18, labelAt: 'bottom', labelY: 4 } },
  { for: 'box', when: { isFrame: true }, look: { ...OUTLINED, fill: 'var(--bg-subtle)', shape: 'rectangle', labelAt: 'top', labelY: -4, padding: 20, fontWeight: 600 } },
  { for: 'box', when: { isAbstract: true }, look: { italic: true } },
  { for: 'box', when: { isContext: true }, look: { borderStyle: 'dashed' } },
  {
    for: 'line',
    look: {
      lineWidth: 1.5, line: LINE, arrowSize: 1.2, label: (e) => e.label, labelWidth: 125, fontSize: 12, textColor: TEXT,
      labelBack: 'var(--bg)', labelBackOpacity: 1, labelBackPadding: 3,
    },
  },
  { for: 'line', when: { kind: 'dependency' }, look: { lineStyle: 'dashed', endArrow: 'open' } },
  { for: 'line', when: { kind: 'generalization' }, look: { endArrow: 'triangle', arrowSize: 1.5 } },
  { for: 'box', marked: 'chosen', look: { outline: ACCENT, outlineWidth: 3, outlineOffset: 3 } },
  { for: 'line', marked: 'near', look: { line: ACCENT, lineWidth: 2.5 } },
];

const labelOf = ({ kind, name, alsoIn }: SystemBox): string =>
  [KEYWORDS[kind] && `«${KEYWORDS[kind]}»`, name, alsoIn && `(also in ${alsoIn.join(', ')})`].filter(Boolean).join('\n');

/** An interface can be drawn more than once, for each component. */
const boxesOf = (view: DiagramView, element: string) => view.boxes().filter((b) => b.item.element === element).map((b) => b.id);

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
  const elements = useMemo((): DiagramItem[] => (!graph || isTooMany ? [] : [
    ...graph.boxes.map((b) => ({ ...b, label: labelOf(b) })),
    ...graph.lines.map((l) => ({ id: l.id, source: l.from, target: l.to, kind: l.kind, label: l.label ?? '' })),
  ]), [graph, isTooMany]);

  const [drawing, setDrawing] = useState<DiagramView | null>(null);

  const element = model?.elements.find((e) => e.id === selected);
  const select = useCallback((id: string | undefined) => {
    const other = model?.elements.find((e) => e.id === id);
    navigate(urlIn('diagrams', { package: service, view: other ? VIEW_OF[other.metaclass] : view, of: other?.id }), { replace: !other || VIEW_OF[other.metaclass] === view });
  }, [model, navigate, service, view]);

  const chosen = element?.id;
  const showChosen = useCallback(() => {
    if (!drawing || drawing.isGone || !chosen) return;
    const target = boxesOf(drawing, chosen);
    if (compact) showAboveSheet(drawing, target, 0.5);
    else uncover(drawing, target, { compact });
  }, [drawing, chosen, compact]);
  const refit = useCallback(() => {
    if (!drawing || drawing.isGone) return;
    drawing.fit(undefined, { maxZoom: 1.25 });
    showChosen();
  }, [drawing, showChosen]);
  const latestRefit = useRef(refit);
  latestRefit.current = refit;

  useEffect(() => {
    if (!drawing || drawing.isGone) return;
    drawing.minZoom = 0.1;
    const off = drawing.onArranged(() => latestRefit.current(), { once: true });
    // A phone is higher than it is wide. The gaps leave room for the text on a line, also inside a frame.
    const boxGap = compact ? 24 : 40;
    drawing.arrange({ by: 'layers', with: 'elk', animate: false, direction: compact ? 'TB' : 'LR', boxGap, groupGap: boxGap, layerGap: compact ? 80 : 150, acrossGroups: true, groupPadding: [30, 20, 20, 20] });
    return off;
  }, [drawing, compact]);

  useEffect(() => {
    if (!drawing) return;
    return drawing.on('tap', ({ box, line }) => { if (!line && box?.item.kind !== 'Interface') select(box?.item.element); });
  }, [drawing, select]);

  useEffect(() => {
    if (!drawing || drawing.isGone) return;
    const target = chosen ? boxesOf(drawing, chosen) : [];
    drawing.together(() => {
      drawing.mark('chosen', target);
      drawing.mark('near', drawing.lines().filter(({ item }) => target.includes(item.source) || target.includes(item.target)).map((l) => l.id));
    });
    showChosen();
  }, [drawing, chosen, showChosen]);

  if (error) return <EmptyState kind="error" inline title="The model could not be read" message={error} action={{ label: 'Try again', onClick: () => void load() }} />;
  if (!model || !graph) return <EmptyState kind="loading" inline />;
  if (!model.canHold) {
    return <EmptyState inline title={`No ${many} in this format`} message="This project is in the earlier file format, which has no room for them. Use Convert to UML… in the project menu, at the top of the page." />;
  }

  const drawn = graph.boxes.filter((b) => !b.isFrame || b.kind !== 'Component').length;
  return (
    <div className="h-full flex flex-col">
      <HeaderTools>
        <HeaderSelect aria-label={`Show one of the ${many}`} className="w-48 max-sm:w-auto max-sm:flex-1" value={chosen ?? ''} onChange={(e) => select(e.target.value || undefined)}>
          <option value="">All {many}</option>
          {[...new Map(graph.boxes.filter((b) => b.kind !== 'Interface').map((b) => [b.element, b])).values()].sort((a, b) => a.name.localeCompare(b.name))
            .map((b) => <option key={b.element} value={b.element}>{b.name} ({KIND_LABEL[b.kind as SystemMetaclass].toLowerCase()})</option>)}
        </HeaderSelect>
        <Only may="system.save"><AddMenu choices={kinds.map((kind) => ({ label: `Add ${KIND_LABEL[kind].toLowerCase()}`, onChoose: () => setAdding(kind) }))} /></Only>
      </HeaderTools>
      <div className="relative flex-1 min-h-0">
        {graph.boxes.length === 0 ? (
          <EmptyState inline title={`No ${many}${service ? ` in ${service}` : ' yet'}`} message={<>{what}{service && <> <Link className="link" to={urlIn('diagrams', { view })}>Show those of the whole model</Link></>}</>} />
        ) : isTooMany ? (
          <TooMany count={graph.boxes.length} view={view} packages={model.elements.filter((e) => VIEW_OF[e.metaclass] === view).map((e) => e.package)} current={service} />
        ) : (
          <>
            <Diagram items={elements} looks={SYSTEM_LOOKS} onView={setDrawing} onResize={refit} padding={fitPadding} className="absolute inset-0" role="img" aria-label={`${title}: ${drawn} elements. The list above it and the table have the same ones as text.`} />
            <DiagramViewportControl view={drawing} />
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
