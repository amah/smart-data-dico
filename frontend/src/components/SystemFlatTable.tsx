/** Tables of use cases and actors, components, or nodes and artifacts. `?of=` is the one whose details are open. */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { usePackageOverview } from '../hooks/usePackageOverview';
import { useSystemModel } from '../hooks/useSystemModel';
import type { SystemElement, SystemListKey, SystemMetaclass, SystemModel } from '../types/system';
import { urlIn, type SystemView } from '../utils/areas';
import { isIn } from '../utils/behaviors';
import { KIND_LABEL, linkedTo, VIEW_OF, VIEWS } from '../utils/system';
import PackageFilter, { usePackageParam } from './PackageFilter';
import SystemForm from './SystemDiagram/SystemForm';
import SystemPanel from './SystemDiagram/SystemPanel';
import { Button, DataTable, EmptyState, Input, Toolbar, type ColumnDef } from './ui';

const muted = { color: 'var(--text-muted)' } as const;
const linkClass = 'inline-flex items-center min-h-6 max-sm:min-h-11 hover:underline';
type Column = ColumnDef<SystemElement>;

const names = (key: string, header: string, accessor: (e: SystemElement) => string): Column => ({ key, header, sortable: true, filterable: true, width: 'minmax(140px, 1.2fr)', accessor });
const refs = (key: SystemListKey, header: string) => names(key, header, (e) => (e[key] ?? []).map((r) => r.name).join(', '));

function columnsOf(view: SystemView, model: SystemModel, select: (id: string) => void): Column[] {
  const nameById = new Map(model.elements.map((e) => [e.id, e.name]));
  const links = (header: string) => names('links', header, (e) => linkedTo(model, e.id).map((id) => nameById.get(id)).filter(Boolean).join(', '));
  const own: Record<SystemView, Column[]> = {
    'use-case': [links('Linked to'), refs('includes', 'Includes'), names('extends', 'Extends', (e) => (e.extends ?? []).map((x) => x.extendedCase.name).join(', ')), refs('subjects', 'System')],
    component: [refs('provided', 'Provides'), refs('required', 'Needs'), refs('realizations', 'Implemented by')],
    deployment: [refs('deployments', 'Installed on it'), links('Connected to'), refs('manifestations', 'Contains')],
  };
  return [
    { key: 'name', header: 'Name', sortable: true, filterable: true, width: 'minmax(170px, 1.3fr)', accessor: (e) => e.name, render: (e) => <button type="button" className={linkClass} style={{ color: 'var(--accent)' }} title={`Show details of ${e.name}`} onClick={() => select(e.id)}>{e.name}</button> },
    { key: 'diagram', header: 'Diagram', width: 90, accessor: () => '', render: (e) => <Link className={linkClass} style={{ color: 'var(--accent)' }} aria-label={`Show ${e.name} in the diagram`} to={urlIn('diagrams', { package: e.package, view, of: e.id })}>Show</Link> },
    ...(view === 'component' ? [] : [{ key: 'kind', header: 'Kind', sortable: true, filterable: true, width: 150, accessor: (e: SystemElement) => KIND_LABEL[e.metaclass] }]),
    { key: 'package', header: 'Package', sortable: true, filterable: true, width: 'minmax(120px, 1fr)', accessor: (e) => e.package },
    ...own[view],
    { key: 'description', header: 'Description', filterable: true, width: 'minmax(180px, 2fr)', accessor: (e) => e.description ?? '' },
  ];
}

export default function SystemFlatTable({ view }: { view: SystemView }) {
  const { title, many, kinds, what } = VIEWS[view];
  const { model, error, load } = useSystemModel();
  const { overview } = usePackageOverview();
  const [packageName, setPackageName] = usePackageParam();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [adding, setAdding] = useState<SystemMetaclass>();

  const select = (id: string | undefined) => {
    const other = model?.elements.find((e) => e.id === id);
    navigate(urlIn('tables', { package: packageName || undefined, view: other ? VIEW_OF[other.metaclass] : view, of: id }), { replace: true });
  };
  const all = useMemo(() => (model?.elements ?? []).filter((e) => VIEW_OF[e.metaclass] === view), [model, view]);
  const columns = model ? columnsOf(view, model, select) : [];
  const needle = text.trim().toLowerCase();
  const rows = all.filter((e) => isIn(e.package, packageName) && (!needle || columns.some((c) => String(c.accessor?.(e) ?? '').toLowerCase().includes(needle))));
  const packages = useMemo(() => (overview?.packages ?? []).map((p) => ({ id: p.path, name: p.path })), [overview]);
  const element = all.find((e) => e.id === params.get('of'));

  return (
    <div className="flex flex-col min-h-0" style={{ flex: 1 }}>
      <Toolbar attached className="max-sm:flex-wrap">
        <h1 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600, color: 'var(--text)' }}>{title}</h1>
        <span role="status" className="whitespace-nowrap" style={{ fontSize: 'var(--fs-sm)', ...muted }}>{model && `${rows.length} of ${all.length}`}</span>
        <Toolbar.Spacer />
        <Input icon="search" size="sm" placeholder={`Search ${many}…`} aria-label={`Search ${many}`} value={text} onChange={(e) => setText(e.currentTarget.value)} width={200} />
        <PackageFilter value={packageName} packages={packages} onChange={setPackageName} />
        {model?.canHold && kinds.map((kind) => <Button key={kind} size="sm" icon="plus" className="max-sm:min-h-11" onClick={() => setAdding(kind)}>Add {KIND_LABEL[kind].toLowerCase()}</Button>)}
      </Toolbar>
      {error ? <EmptyState kind="error" attached title="The model could not be read" message={error} action={{ label: 'Try again', onClick: () => void load() }} />
        : !model ? <EmptyState kind="loading" attached message={`Loading ${many}…`} />
          : (
            <div className="flex flex-1 min-h-0">
              <div className="flex flex-col flex-1 min-w-0 min-h-0">
                <DataTable<SystemElement>
                  columns={columns}
                  rows={rows}
                  getRowKey={(e) => e.id}
                  selectedRow={element?.id}
                  resizeKey={`flat-${view}`}
                  stickyHeader
                  attached
                  showFilterRow
                  pageSize={100}
                  emptyMessage={(
                    <EmptyState
                      inline
                      title={all.length === 0 ? `No ${many} yet` : `No ${many} match the filters`}
                      message={all.length > 0 ? undefined : model.canHold ? what : 'This project is in the earlier file format, which has no room for them. Use Convert to UML… in the project menu, at the top of the page.'}
                      action={all.length === 0 ? undefined : { label: 'Clear filters', onClick: () => { setText(''); setPackageName(''); } }}
                    />
                  )}
                />
              </div>
              {element && <SystemPanel key={element.id} model={model} element={element} area="tables" onSelect={select} onChanged={load} />}
            </div>
          )}
      {adding && model && <SystemForm model={model} metaclass={adding} packageName={packageName || undefined} onClose={() => setAdding(undefined)} onSaved={async (id) => { await load(); setAdding(undefined); navigate(urlIn('tables', { package: packageName || undefined, view, of: id }), { replace: true }); }} />}
    </div>
  );
}
