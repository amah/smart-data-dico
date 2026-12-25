/**
 * Compare versions: what changed in the model between two of them, as a list
 * that follows the model or as a diagram. The versions, the filters and the
 * element looked at are all in the address, so any of it can be sent to
 * somebody else, and stays when going from the list to the diagram.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ChangeDiagram from '../components/changes/ChangeDiagram';
import ChangeTree from '../components/changes/ChangeTree';
import { Button, EmptyState, Icon } from '../components/ui';
import { useCommand } from '../kernel/useCommand';
import type { ChangeNode, ModelChanges } from '../types/changes';
import { countsOf, filterChanges, kindsIn, STATUS_LABEL, STATUS_SIGN, STATUSES, type OwnStatus } from '../utils/changeTree';
import { errorText } from '../utils/errorText';
import { EMPTY_TREE } from '../utils/versionLinks';

interface BranchRefs {
  current: string;
  local: string[];
  remote: string[];
}

interface RefOption {
  value: string;
  label: string;
  group?: 'Workspaces and branches' | 'Remote branches' | 'Versions';
}

export function buildRefOptions(branches: BranchRefs, commits: Array<{ hash: string; message?: string }>): RefOption[] {
  return [
    { value: 'HEAD', label: 'Last saved version' },
    { value: '', label: 'Current files, also unsaved' },
    ...[...new Set(branches.local)].map((b): RefOption => ({ value: b, label: b === branches.current ? `${b} (current)` : b, group: 'Workspaces and branches' })),
    ...[...new Set(branches.remote)].map((b): RefOption => ({ value: b, label: b.replace(/^remotes\//, ''), group: 'Remote branches' })),
    ...commits.map((c): RefOption => ({ value: c.hash, label: `${(c.message || 'No message').slice(0, 60)} (${c.hash.slice(0, 7)})`, group: 'Versions' })),
  ];
}

/** An option for a version that a link asks for and the lists don't have. */
export function withRef(options: RefOption[], ref: string): RefOption[] {
  if (options.some((o) => o.value === ref)) return options;
  const short = (id: string) => (/^[0-9a-f]{40}$/.test(id) ? id.slice(0, 7) : id);
  const label = ref === EMPTY_TREE ? 'Before the first version'
    : ref.endsWith('^') ? `Before ${short(ref.slice(0, -1))}`
      : short(ref);
  return [{ value: ref, label }, ...options];
}

const field = {
  minWidth: 0, padding: '0 6px', fontSize: 'var(--fs-sm)', background: 'var(--bg-raised)', color: 'var(--text)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)',
} as const;
const fieldClass = 'h-7 max-sm:h-11 max-sm:w-full';
/** Two beside each other on a phone. */
const half = 'h-7 max-sm:h-11 max-sm:flex-1';
const CLASSIFIERS = new Set(['Class', 'Interface', 'DataType', 'Enumeration']);

function VersionSelect({ label, value, options, onChange }: { label: string; value: string; options: RefOption[]; onChange: (ref: string) => void }) {
  const all = withRef(options, value);
  const option = (o: RefOption) => <option key={o.value || 'now'} value={o.value}>{o.label}</option>;
  return (
    <label className="flex flex-col gap-0.5 min-w-0 max-sm:w-full sm:w-72" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
      {label}
      <select className={fieldClass} style={field} value={value} onChange={(e) => onChange(e.target.value)}>
        {all.filter((o) => !o.group).map(option)}
        {(['Workspaces and branches', 'Remote branches', 'Versions'] as const).map((group) => {
          const grouped = all.filter((o) => o.group === group);
          return grouped.length > 0 && <optgroup key={group} label={group}>{grouped.map(option)}</optgroup>;
        })}
      </select>
    </label>
  );
}

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-2.5 h-7 max-sm:h-11 hover:bg-[var(--bg-hover)]"
      style={{
        fontSize: 'var(--fs-sm)', borderRadius: 'var(--radius-md)', border: `1px solid ${pressed ? 'var(--accent)' : 'var(--border-strong)'}`,
        background: pressed ? 'var(--accent-soft)' : 'var(--bg-raised)', color: 'var(--text)', fontWeight: pressed ? 600 : 400,
      }}
    >
      {children}
    </button>
  );
}

export default function LogicalDiffPage() {
  const run = useCommand();
  const [params, setParams] = useSearchParams();
  const left = params.get('left') ?? 'HEAD';
  const right = params.get('right') ?? '';
  // `service` is how links from before named the package.
  const service = params.get('service');
  const packageName = params.get('package') ?? (service && service !== '__all__' ? service : '');
  const status = STATUSES.find((s) => s === params.get('status'));
  const kind = params.get('kind') ?? '';
  const breaking = params.get('breaking') === '1';
  const text = params.get('q') ?? '';
  const chosen = params.get('element') ?? undefined;
  const view = params.get('view') === 'diagram' ? 'diagram' : 'list';

  const set = useCallback((values: Record<string, string | undefined>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries({ ...values, ...('package' in values ? { service: undefined } : {}) })) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  const setVersions = (l: string, r: string) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('left', l);
      next.set('right', r);
      next.delete('element');
      next.delete('done');
      return next;
    }, { replace: true });
  };

  const [commits, setCommits] = useState<Array<{ hash: string; message?: string }>>([]);
  const [branches, setBranches] = useState<BranchRefs>({ current: '', local: [], remote: [] });
  useEffect(() => {
    run('data-dictionary.git.log', { limit: 50 }).then((data: any) => setCommits(data || [])).catch(() => {});
    run('data-dictionary.git.listBranches').then((data) => {
      const current = typeof data.current === 'object' ? data.current.name : data.current;
      setBranches({ current: current || '', local: data.local || data.branches || data.all || [], remote: data.remote || [] });
    }).catch(() => {});
  }, [run]);
  const options = useMemo(() => buildRefOptions(branches, commits), [branches, commits]);

  const [result, setResult] = useState<ModelChanges>();
  const [error, setError] = useState<string>();
  const latest = useRef(0);
  const compare = useCallback(async () => {
    const mine = ++latest.current;
    // Never leave the previous answer standing under other versions.
    setResult(undefined);
    setError(undefined);
    try {
      const next = await run('data-dictionary.diff.getChanges', { before: left, after: right });
      if (mine === latest.current) setResult(next);
    } catch (e) {
      if (mine === latest.current) setError(errorText(e, 'The versions could not be compared.'));
    }
  }, [left, right, run]);
  useEffect(() => { void compare(); }, [compare]);

  useEffect(() => {
    const before = document.title;
    document.title = 'Compare versions';
    return () => { document.title = before; };
  }, []);

  const all = useMemo(() => result?.changes ?? [], [result]);
  const kinds = useMemo(() => kindsIn(all), [all]);
  // The numbers say what each button would show, so they follow the other filters.
  const counts = useMemo(() => countsOf(filterChanges(all, { package: packageName, kind, text })), [all, packageName, kind, text]);
  const shown = useMemo(() => filterChanges(all, { package: packageName, status, kind, text, breaking }), [all, packageName, status, kind, text, breaking]);
  const isFiltered = !!(packageName || status || kind || text || breaking);
  const total = countsOf(shown).total;

  // Only what is in the current files has a page to open.
  const linkTo = useCallback((node: ChangeNode, parent?: ChangeNode) => {
    if (right !== '' || !parent || parent.metaclass !== 'Package' || node.status === 'removed' || !CLASSIFIERS.has(node.metaclass)) return undefined;
    return `/packages/${encodeURIComponent(parent.name.split('/')[0])}/entities/${encodeURIComponent(node.name)}`;
  }, [right]);
  const choose = useCallback((key: string | undefined) => set({ element: key }), [set]);
  const choosePackage = useCallback((name: string) => set({ package: name, element: undefined }), [set]);

  const done = params.get('done');
  const viewSwitch = (
    <div role="group" aria-label="Show as" className="inline-flex shrink-0" style={{ border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', padding: 2, gap: 2 }}>
      {([['list', 'List', 'rows'], ['diagram', 'Diagram', 'diagram']] as const).map(([value, label, icon]) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => set({ view: value === 'list' ? undefined : value })}
          className="inline-flex items-center gap-1.5 px-2.5 h-6 max-sm:h-10"
          style={{ borderRadius: 'var(--radius-sm)', fontSize: 'var(--fs-sm)', background: view === value ? 'var(--bg-active)' : undefined, color: view === value ? 'var(--text)' : 'var(--text-muted)', fontWeight: view === value ? 600 : 400 }}
        >
          <Icon name={icon} size={13} />{label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-4 h-full" style={{ padding: 16 }}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h1 style={{ fontSize: 'var(--fs-2xl)', fontWeight: 600, margin: 0 }}>Compare versions</h1>
        <div className="flex gap-4 items-center" style={{ fontSize: 'var(--fs-sm)', color: 'var(--accent)' }}>
          <Link className="link inline-flex items-center min-h-6 max-sm:min-h-11" to="/version/history">History</Link>
          <Link className="link inline-flex items-center min-h-6 max-sm:min-h-11" to="/version/save">Save and publish</Link>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <VersionSelect label="Before" value={left} options={options} onChange={(ref) => setVersions(ref, right)} />
        <Button size="md" className="max-sm:!h-11 max-sm:min-w-11 justify-center" variant="ghost" icon="sort" iconOnly aria-label="Swap before and after" title="Swap before and after" onClick={() => setVersions(right, left)} />
        <VersionSelect label="After" value={right} options={options} onChange={(ref) => setVersions(left, ref)} />
        <Button size="md" className="max-sm:!h-11" variant="secondary" onClick={compare} disabled={!result && !error}>{result || error ? 'Compare again' : 'Comparing…'}</Button>
      </div>

      {done && (
        <p role="status" style={{ margin: 0, padding: '8px 12px', fontSize: 'var(--fs-md)', background: 'var(--success-soft)', border: '1px solid var(--success)', borderRadius: 'var(--radius-sm)' }}>
          {done === 'merge' ? 'The workspace was merged.' : 'The version was undone.'} This is what changed in your model.
        </p>
      )}
      <div role="status" className="sr-only">{result ? `${total} ${total === 1 ? 'change' : 'changes'}` : error ? '' : 'Comparing'}</div>

      {error && (
        <div role="alert" style={{ padding: '10px 12px', fontSize: 'var(--fs-md)', color: 'var(--text)', background: 'var(--danger-soft)', border: '1px solid var(--danger)', borderRadius: 'var(--radius-sm)' }}>{error}</div>
      )}
      {!result && !error && <EmptyState kind="loading" inline title="Comparing the two versions" />}
      {result && result.count === 0 && <EmptyState inline title="No differences" message="The model is the same in both versions." />}

      {result && result.count > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Toggle pressed={!status && !breaking} onClick={() => set({ status: undefined, breaking: undefined })}>All {counts.total}</Toggle>
            {STATUSES.filter((s) => counts[s] > 0 || s === status).map((s: OwnStatus) => (
              <Toggle key={s} pressed={status === s} onClick={() => set({ status: status === s ? undefined : s })}>
                <span aria-hidden="true" className="font-mono">{STATUS_SIGN[s]}</span>{STATUS_LABEL[s]} {counts[s]}
              </Toggle>
            ))}
            {(counts.breaking > 0 || breaking) && (
              <Toggle pressed={breaking} onClick={() => set({ breaking: breaking ? undefined : '1' })}><Icon name="warning" size={12} />May break {counts.breaking}</Toggle>
            )}
            <span className="sm:flex-1" />
            {viewSwitch}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" aria-label="Filter by name" placeholder="Filter by name" className={`${fieldClass} sm:w-56`} style={field} value={text} onChange={(e) => set({ q: e.target.value })} />
            <select aria-label="Package" className={half} style={field} value={packageName} onChange={(e) => choosePackage(e.target.value)}>
              <option value="">All packages</option>
              {packageName && !all.some((p) => p.name === packageName) && <option value={packageName}>{packageName} (no change)</option>}
              {all.map((p) => <option key={p.key} value={p.name}>{p.name}</option>)}
            </select>
            <select aria-label="Kind of element" className={half} style={field} value={kind} onChange={(e) => set({ kind: e.target.value })}>
              <option value="">All kinds of element</option>
              {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
            {isFiltered && <Button size="md" className="max-sm:!h-11" variant="ghost" onClick={() => set({ package: undefined, status: undefined, kind: undefined, q: undefined, breaking: undefined })}>Clear filters</Button>}
          </div>
          {shown.length === 0
            ? <EmptyState inline title="No change matches the filters" message={`There are ${result.count} changes without them.`} />
            : view === 'list'
              ? <ChangeTree key={`${left} ${right}`} nodes={shown} chosen={chosen} linkTo={linkTo} />
              : (
                <div className="flex-1 min-h-[420px]" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
                  <ChangeDiagram nodes={shown} chosen={chosen} onChoose={choose} onPackage={choosePackage} />
                </div>
              )}
        </>
      )}
    </div>
  );
}
