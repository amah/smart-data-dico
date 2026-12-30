/**
 * PackageDiagram — the whole model at a glance: a UML package diagram with a
 * dashed arrow from each package to those it depends on. Where exploring starts,
 * and quick to draw whatever the size of the packages.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from '../../navigation';
import { Diagram, type DiagramItem, type DiagramView, type Look } from '../../diagram';
import { useMay } from '../../hooks/useCanEdit';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { usePackageOverview } from '../../hooks/usePackageOverview';
import { urlIn } from '../../utils/areas';
import DiagramViewportControl from '../CytoscapeGraph/DiagramViewportControl';
import { fitPadding, uncover } from '../CytoscapeGraph/diagramViewport';
import { EmptyState, HeaderSelect, HeaderTools } from '../ui';
import PackageDetails from './PackageDetails';
import { entitiesOf, packageGraph, type PackageGraph } from './packageGraph';

/**
 * With more dependencies than this, the arrows would hide the packages: they are
 * put in rows instead, with only the arrows of the chosen one.
 */
const MAX_ARROWS = 60;
const isDense = (graph: PackageGraph) => graph.dependencies.length > MAX_ARROWS;

const LINE = 'var(--text-muted)';
const ACCENT = 'var(--accent)';

const LOOKS: Look[] = [
  {
    for: 'box',
    look: {
      label: (n) => n.label, width: (n) => n.width, height: 64,
      // UML's folder: a box with a tab at the top left.
      shape: 'polygon', points: [-1, -1, -0.35, -1, -0.35, -0.68, 1, -0.68, 1, 1, -1, 1],
      labelAt: 'center', labelY: 8, labelWidth: Infinity, lineHeight: 1.35, fontSize: 13, textColor: 'var(--text)', fill: 'var(--bg-raised)', borderWidth: 1.5, border: LINE,
    },
  },
  {
    for: 'line',
    look: {
      lineWidth: 1.5, lineStyle: 'dashed', line: LINE, endArrow: 'open', arrowSize: 1.2, label: (e) => String(e.count), fontSize: 11, textColor: 'var(--text)',
      labelBack: 'var(--bg)', labelBackOpacity: 1, labelBackPadding: 3,
    },
  },
  { for: 'line', when: { dense: true }, look: { hidden: true } },
  { marked: 'away', look: { opacity: 0.25 } },
  { for: 'line', marked: 'near', look: { hidden: false, line: ACCENT, lineWidth: 2 } },
  { for: 'box', marked: 'chosen', look: { border: ACCENT, borderWidth: 3 } },
];

function toElements(graph: PackageGraph): DiagramItem[] {
  const { packages, dependencies } = graph;
  // Starting from a circle rather than at random gives the same picture each time.
  const position = (i: number) => {
    const angle = (2 * Math.PI * i) / packages.length;
    const radius = 60 * packages.length;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  };
  return [
    ...packages.map((p, i) => ({ id: p.name, label: `${p.name}\n${entitiesOf(p)}`, width: Math.max(130, p.name.length * 8 + 32), at: position(i) })),
    ...dependencies.map((d) => ({ id: `${d.from}→${d.to}`, source: d.from, target: d.to, count: d.count, dense: isDense(graph) })),
  ];
}

export default function PackageDiagram() {
  const { overview, failed, retry } = usePackageOverview();
  const compact = useCompactScreen();
  const canAdd = useMay('packages.add');
  const navigate = useNavigate();

  // Read again on every visit: only draw again when something changed.
  const text = overview && JSON.stringify(packageGraph(overview));
  const graph = useMemo(() => (text === undefined ? undefined : (JSON.parse(text) as PackageGraph)), [text]);
  const elements = useMemo(() => (graph ? toElements(graph) : []), [graph]);
  const [view, setView] = useState<DiagramView | null>(null);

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
    if (view && !view.isGone && chosen && view.box(chosen)) uncover(view, [chosen], { compact, duration });
  }, [view, chosen, compact]);

  const refit = useCallback(() => {
    if (!view || view.isGone) return;
    // A few packages would otherwise fill the screen.
    view.fit(undefined, { maxZoom: 1.25 });
    showChosen(0);
  }, [view, showChosen]);
  const latestRefit = useRef(refit);
  latestRefit.current = refit;

  useEffect(() => {
    if (!view || view.isGone || !graph) return;
    view.minZoom = 0.1;
    const off = view.onArranged(() => latestRefit.current(), { once: true });
    view.arrange(isDense(graph) ? { by: 'rows', gap: 28, animate: false } : { by: 'force', animate: false, randomize: false, careful: true, lineLength: 170 });
    return off;
  }, [view, graph]);

  useEffect(() => {
    if (!view) return;
    const pointer = (cursor: string) => () => { view.element.style.cursor = cursor; };
    const off = [
      view.on('tap', ({ box, line }) => { if (line) choose(line.item.source, line.item.target); else choose(box?.id ?? null); }),
      view.on('open', ({ box }) => { if (box) navigate(urlIn('diagrams', { package: box.id })); }),
      view.on('over', ({ box, line }) => pointer(box || line ? 'pointer' : '')()),
      view.on('out', pointer('')),
    ];
    return () => off.forEach((stop) => stop());
  }, [view, choose, navigate]);

  useEffect(() => {
    if (!view || view.isGone) return;
    const near = new Set(chosen ? view.around(chosen) : []);
    const lines = view.lines().map((l) => l.id);
    view.together(() => {
      view.mark('chosen', near.size > 0 ? [chosen!] : []);
      view.mark('near', lines.filter((id) => near.has(id)));
      view.mark('away', near.size > 0 ? [...view.boxes().map((b) => b.id), ...lines].filter((id) => !near.has(id)) : []);
    });
    showChosen(200);
  }, [view, chosen, showChosen]);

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
        <Diagram items={elements} looks={LOOKS} onView={setView} onResize={refit} padding={fitPadding} className="absolute inset-0" />
        <p className="absolute left-3 bottom-2 m-0 max-sm:hidden pointer-events-none" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
          {isDense(graph) ? 'Click a package to see what it depends on.' : 'An arrow points to a package that is needed.'} Double-click a package to open it.
        </p>
        <DiagramViewportControl view={view} />
        {node && <PackageDetails key={node.name} node={node} graph={graph} openDependency={openDependency} onSelect={choose} onClose={() => choose(null)} compact={compact} />}
      </div>
    </div>
  );
}
