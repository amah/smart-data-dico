/**
 * Tables of what the model does: its state machines, its activities (operations
 * with steps) or its events, across all packages. `?package=` keeps those of one
 * package, `?q=` those that match, and `?of=` marks one of them.
 */
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useBehaviors } from '../hooks/useBehaviors';
import { usePackageOverview } from '../hooks/usePackageOverview';
import type { ActivitySummary, BehaviorList, EventSummary, StateMachineSummary } from '../types/behaviors';
import { urlIn, type BehaviorView } from '../utils/areas';
import { isIn, pageOf } from '../utils/behaviors';
import PackageFilter, { usePackageParam } from './PackageFilter';
import { DataTable, EmptyState, Input, Toolbar, type ColumnDef } from './ui';

export type BehaviorTableKind = 'state-machines' | 'activities' | 'events';
type Row = StateMachineSummary | ActivitySummary | EventSummary;

const muted = { color: 'var(--text-muted)' } as const;
const linkClass = 'inline-flex items-center min-h-6 max-sm:min-h-11 hover:underline';

const nameColumn = <R extends Row>(tab: Parameters<typeof pageOf>[1]): ColumnDef<R> => ({
  key: 'name', header: 'Name', sortable: true, filterable: true, width: 'minmax(180px, 1.3fr)', accessor: (r) => r.name,
  render: (r) => <Link className={linkClass} style={{ color: 'var(--accent)' }} title={`Open it in ${r.owner ?? r.package}`} to={pageOf(r, tab)}>{r.name}</Link>,
});
const about = <R extends Row>(): ColumnDef<R>[] => [
  { key: 'owner', header: 'Class', sortable: true, filterable: true, width: 'minmax(130px, 1fr)', accessor: (r) => r.owner ?? '' },
  { key: 'package', header: 'Package', sortable: true, filterable: true, width: 'minmax(130px, 1fr)', accessor: (r) => r.package, render: (r) => <span style={muted}>{r.package}</span> },
];
const description = <R extends Row>(): ColumnDef<R> =>
  ({ key: 'description', header: 'Description', filterable: true, width: 'minmax(200px, 2fr)', accessor: (r) => r.description ?? '', render: (r) => <span style={muted}>{r.description}</span> });
const number = <R extends Row>(key: string, header: string, accessor: (r: R) => number): ColumnDef<R> => ({ key, header, sortable: true, width: 100, align: 'right', accessor });
const names = <R extends Row>(key: string, header: string, accessor: (r: R) => string): ColumnDef<R> => ({ key, header, sortable: true, filterable: true, width: 'minmax(150px, 1.2fr)', accessor });

/** Beside the name, so that it is in sight on a narrow screen. */
const diagrams = <R extends Row>(views: Array<[BehaviorView, string]>, width: number): ColumnDef<R> => ({
  key: 'diagram', header: 'Diagram', width, accessor: () => '',
  render: (r) => (
    <span className="inline-flex gap-3">
      {views.map(([view, label]) => (
        <Link key={view} className={linkClass} style={{ color: 'var(--accent)' }} aria-label={`${label} of ${r.name}`} to={urlIn('diagrams', { package: r.package, view, of: r.id })}>{label}</Link>
      ))}
    </span>
  ),
});

function columnsOf(kind: BehaviorTableKind, { activities, events }: BehaviorList): ColumnDef<Row>[] {
  if (kind === 'state-machines') {
    const columns: ColumnDef<StateMachineSummary>[] = [
      nameColumn('state-machines'), diagrams([['state-machine', 'State machine']], 130), ...about<StateMachineSummary>(),
      number('states', 'States', (m) => m.states), number('transitions', 'Transitions', (m) => m.transitions), description(),
    ];
    return columns as ColumnDef<Row>[];
  }
  if (kind === 'activities') {
    const eventNames = new Map(events.map((e) => [e.id, e.name]));
    const list = (ids: string[]) => ids.map((id) => eventNames.get(id)).filter(Boolean).join(', ');
    const columns: ColumnDef<ActivitySummary>[] = [
      nameColumn('actions'), diagrams([['activity', 'Activity'], ['sequence', 'Sequence']], 160), ...about<ActivitySummary>(),
      { key: 'kind', header: 'Kind', sortable: true, filterable: true, width: 110, accessor: (a) => (a.isQuery ? 'Query' : 'Command') },
      number('steps', 'Steps', (a) => a.steps), names('sends', 'Sends', (a) => list(a.sends)), names('receives', 'Waits for', (a) => list(a.receives)), description(),
    ];
    return columns as ColumnDef<Row>[];
  }
  const by = (which: 'sends' | 'receives') => {
    const users = new Map<string, string[]>();
    for (const a of activities) for (const id of a[which]) users.set(id, [...(users.get(id) ?? []), `${a.owner}.${a.name}`]);
    return (e: EventSummary) => (users.get(e.id) ?? []).join(', ');
  };
  const columns: ColumnDef<EventSummary>[] = [
    nameColumn('events'), ...about<EventSummary>(), names('sentBy', 'Sent by', by('sends')), names('receivedBy', 'Received by', by('receives')),
    names('attributes', 'Carries', (e) => e.attributes.join(', ')), description(),
  ];
  return columns as ColumnDef<Row>[];
}

const KINDS: Record<BehaviorTableKind, { title: string; rows: (list: BehaviorList) => Row[]; how: string }> = {
  'state-machines': { title: 'State machines', rows: (l) => l.stateMachines, how: 'Add one in the State machines tab of an entity.' },
  activities: { title: 'Activities', rows: (l) => l.activities, how: 'An activity is an operation with steps. Add them in the Actions tab of an entity.' },
  events: { title: 'Events', rows: (l) => l.events, how: 'Add one in the Events tab of an entity.' },
};

export default function BehaviorFlatTable({ kind }: { kind: BehaviorTableKind }) {
  const { title, rows: rowsOf, how } = KINDS[kind];
  const { list, error, load } = useBehaviors();
  const { overview } = usePackageOverview();
  const [packageName, setPackageName] = usePackageParam();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const search = (value: string) => {
    setText(value);
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set('q', value);
      else next.delete('q');
      return next;
    }, { replace: true });
  };

  const all = useMemo(() => (list ? rowsOf(list) : []), [list, rowsOf]);
  const columns = useMemo(() => (list ? columnsOf(kind, list) : []), [kind, list]);
  const needle = text.trim().toLowerCase();
  const rows = useMemo(() => all.filter((r) => isIn(r.package, packageName)
    && (!needle || columns.some((c) => String(c.accessor?.(r) ?? '').toLowerCase().includes(needle)))), [all, columns, packageName, needle]);
  const packages = useMemo(() => (overview?.packages ?? []).map((p) => ({ id: p.path, name: p.path })), [overview]);
  const lower = title.toLowerCase();

  return (
    <div className="flex flex-col min-h-0" style={{ flex: 1 }}>
      <Toolbar attached>
        <h1 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600, color: 'var(--text)' }}>{title}</h1>
        <span role="status" className="whitespace-nowrap" style={{ fontSize: 'var(--fs-sm)', ...muted }}>{list && `${rows.length} of ${all.length}`}</span>
        <Toolbar.Spacer />
        <Input icon="search" size="sm" placeholder={`Search ${lower}…`} aria-label={`Search ${lower}`} value={text} onChange={(e) => search(e.currentTarget.value)} width={220} />
        <PackageFilter value={packageName} packages={packages} onChange={setPackageName} />
      </Toolbar>
      {error ? <EmptyState kind="error" attached title="The model could not be read" message={error} action={{ label: 'Try again', onClick: load }} />
        : !list ? <EmptyState kind="loading" attached message={`Loading ${lower}…`} />
          : (
            <DataTable<Row>
              key={kind}
              columns={columns}
              rows={rows}
              getRowKey={(r) => r.id}
              selectedRow={params.get('of')}
              resizeKey={`flat-${kind}`}
              stickyHeader
              attached
              showFilterRow
              pageSize={100}
              emptyMessage={(
                <EmptyState
                  inline
                  title={all.length === 0 ? `No ${lower} yet` : `No ${lower} match the filters`}
                  message={all.length === 0 ? how : undefined}
                  action={all.length === 0 ? undefined : { label: 'Clear filters', onClick: () => { setText(''); setParams({}, { replace: true }); } }}
                />
              )}
            />
          )}
    </div>
  );
}
