/**
 * How complete the model is, and what to do about it. Scores by package, with
 * the elements of a package under it; or, with `?view=findings`, everything
 * that is wrong or missing. `?package=` keeps to one package in both.
 */
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from '../navigation';
import { useAnswer } from '../model/hooks';
import { useCompactScreen } from '../hooks/useCompactScreen';
import PackageFilter, { usePackageParam } from '../components/PackageFilter';
import TableHeader from '../components/TableHeader';
import { Chip, DataTable, EmptyState, HeaderSelect, Icon, type ColumnDef } from '../components/ui';
import type { ElementQuality, PackageQuality, QualityFinding, QualityReport } from '../plugins/data-dictionary/services/ImportExportService';
import { isIn } from '../utils/behaviors';
import { elementPage, kindLabel } from '../utils/elementPage';

type Tone = 'success' | 'warning' | 'danger';

const scoreTone = (score: number): Tone => {
  if (score >= 80) return 'success';
  if (score >= 50) return 'warning';
  return 'danger';
};

const METRICS: Array<{ key: 'descriptionCoverage' | 'metadataCoverage' | 'relationshipCoverage' | 'overallScore'; label: string; tooltip: string }> = [
  { key: 'descriptionCoverage', label: 'Described', tooltip: 'Elements that have a description' },
  { key: 'metadataCoverage', label: 'Correct', tooltip: 'Elements without errors or warnings, such as a stereotype that misses a value' },
  { key: 'relationshipCoverage', label: 'Linked', tooltip: 'Elements that refer to another one, or that another one refers to' },
  { key: 'overallScore', label: 'Overall', tooltip: 'Description 30%, descriptions of attributes 30%, links 20%, correctness 20%' },
];

const SEVERITY: Record<QualityFinding['severity'], { label: string; tone: 'danger' | 'warning' | 'neutral' }> = {
  error: { label: 'Error', tone: 'danger' }, warning: { label: 'Warning', tone: 'warning' }, advice: { label: 'Advice', tone: 'neutral' },
};

const linkClass = 'inline-flex items-center min-h-6 max-sm:min-h-11 hover:underline';

const COLUMNS: ColumnDef<QualityFinding>[] = [
  { key: 'severity', header: 'Severity', sortable: true, filterable: true, width: 110, accessor: (f) => SEVERITY[f.severity].label, render: (f) => <Chip tone={SEVERITY[f.severity].tone} soft>{SEVERITY[f.severity].label}</Chip> },
  {
    key: 'element', header: 'Element', sortable: true, filterable: true, width: 'minmax(150px, 1fr)', accessor: (f) => f.element?.name ?? f.package ?? 'Whole model',
    render: (f) => {
      const to = f.element ? elementPage(f.element, f.package) : f.package && `/packages/${f.package}`;
      const name = f.element?.name || f.package || 'Whole model';
      return to ? <Link className={linkClass} style={{ color: 'var(--accent)' }} to={to}>{name}</Link> : name;
    },
  },
  {
    key: 'message', header: 'What to improve', filterable: true, wrap: true, width: 'minmax(260px, 3fr)', accessor: (f) => `${f.message} ${f.at ?? ''}`,
    render: (f) => <>{f.message.charAt(0).toUpperCase() + f.message.slice(1)}{f.at && <span style={{ color: 'var(--text-muted)' }}> · {f.at}</span>}</>,
  },
  { key: 'kind', header: 'Kind', sortable: true, filterable: true, width: 140, accessor: (f) => (f.element ? kindLabel(f.element.metaclass) : f.package ? 'Package' : '') },
  { key: 'package', header: 'Package', sortable: true, filterable: true, width: 'minmax(120px, 1fr)', accessor: (f) => f.package ?? '' },
];

/** The same on a phone, where the columns would only fit by moving the table sideways. */
const PHONE_COLUMNS: ColumnDef<QualityFinding>[] = [
  { ...COLUMNS[0], width: 104 },
  {
    key: 'finding', header: 'What to improve', filterable: true, wrap: true, width: 'minmax(0, 1fr)', accessor: (f) => COLUMNS.slice(1).map((column) => column.accessor?.(f)).join(' '),
    render: (f) => (
      <>
        <span style={{ display: 'block' }}>{COLUMNS[1].render?.(f)}</span>
        <span style={{ display: 'block' }}>{COLUMNS[2].render?.(f)}</span>
        {f.element && <span style={{ display: 'block', padding: '2px 0 4px', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>{kindLabel(f.element.metaclass)}{f.package && ` in ${f.package}`}</span>}
      </>
    ),
  },
];

const matches = (needle: string, ...texts: Array<string | undefined>) => texts.some((t) => t?.toLowerCase().includes(needle));

export default function QualityDashboardPage() {
  const { answer: report, refusal, refresh } = useAnswer('quality.report', []);
  const error = report ? null : refusal?.reason;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const [packageName, setPackageName] = usePackageParam();
  const isFindings = params.get('view') === 'findings';
  const isPhone = useCompactScreen();

  const needle = search.trim().toLowerCase();
  const packages = useMemo(() => (report?.packages ?? []).filter((p) => isIn(p.name, packageName) && (!needle || matches(needle, p.name, ...p.entities.map((e) => e.name)))), [report, packageName, needle]);
  const findings = useMemo(
    () => (report?.findings ?? []).filter((f) => isIn(f.package ?? '', packageName) && (!needle || matches(needle, f.element?.name, f.message, f.at, f.package))).map((f, i) => ({ ...f, key: i })),
    [report, packageName, needle],
  );
  const showFindings = (name?: string) => setParams({ view: 'findings', ...(name && { package: name }) });
  const clear = () => { setSearch(''); setPackageName(''); };

  return (
    <div className="flex flex-col min-h-0" style={{ flex: 1 }}>
      <TableHeader
        title="Quality"
        shown={report ? (isFindings ? findings : packages).length : undefined}
        total={report ? (isFindings ? report.findings : report.packages).length : undefined}
        search={search}
        onSearch={setSearch}
      >
        <HeaderSelect
          aria-label="Show"
          className="shrink-0 max-sm:w-36"
          value={isFindings ? 'findings' : 'scores'}
          onChange={(e) => setParams({ ...(e.target.value === 'findings' && { view: 'findings' }), ...(packageName && { package: packageName }) })}
        >
          <option value="scores">Scores</option>
          <option value="findings">What to improve</option>
        </HeaderSelect>
        <PackageFilter value={packageName} packages={(report?.packages ?? []).map((p) => ({ id: p.name, name: p.name }))} onChange={setPackageName} />
      </TableHeader>
      {error ? <EmptyState kind="error" title="No quality report" message={error} action={{ label: 'Try again', onClick: () => void refresh() }} />
        : !report ? <EmptyState kind="loading" message="Checking the model…" />
          : isFindings ? (
            <DataTable
              // Another table: its columns have no widths in common.
              key={isPhone ? 'phone' : 'wide'}
              columns={isPhone ? PHONE_COLUMNS : COLUMNS}
              rows={findings}
              getRowKey={(f) => (f as QualityFinding & { key: number }).key}
              resizeKey={isPhone ? undefined : 'quality-findings'}
              stickyHeader
              maxHeight="none"
              showFilterRow
              pageSize={100}
              emptyMessage={report.findings.length === 0
                ? <EmptyState inline icon="check" title="Nothing to improve" message="Every element is described, linked and correct." />
                : <EmptyState inline title="Nothing matches the filters" action={{ label: 'Clear filters', onClick: clear }} />}
            />
          ) : <Scores report={report} packages={packages} isFiltered={!!needle || !!packageName} expanded={expanded} onExpand={setExpanded} onClear={clear} onFindings={showFindings} />}
    </div>
  );
}

const average = (packages: PackageQuality[], key: (typeof METRICS)[number]['key']): number => {
  const filled = packages.filter((p) => p.entityCount > 0);
  return filled.length === 0 ? 100 : Math.round(filled.reduce((sum, p) => sum + p[key], 0) / filled.length);
};

interface ScoresProps {
  report: QualityReport;
  packages: PackageQuality[];
  isFiltered: boolean;
  expanded: string | null;
  onExpand: (name: string | null) => void;
  onClear: () => void;
  onFindings: (name?: string) => void;
}

function Scores({ report, packages, isFiltered, expanded, onExpand, onClear, onFindings }: ScoresProps) {
  if (packages.length === 0) {
    return isFiltered
      ? <EmptyState title="No packages match the filters" action={{ label: 'Clear filters', onClick: onClear }} />
      : <EmptyState title="No packages yet" message="Scores appear once the project has a package with classes in it." />;
  }
  return (
    <div style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'auto' }}>
      <div role="table" aria-label="Scores by package" style={{ display: 'grid', gridTemplateColumns: `minmax(170px, 1.2fr) repeat(${METRICS.length}, minmax(120px, 1fr)) 90px 110px`, fontSize: 'var(--fs-md)' }}>
        <div role="row" style={{ display: 'contents' }}>
          <HeaderCell>Package</HeaderCell>
          {METRICS.map((m, i) => <HeaderCell key={m.key} align="center" title={m.tooltip} emphasized={i === METRICS.length - 1}>{m.label}</HeaderCell>)}
          <HeaderCell align="center" title="Classes, use cases, components and the other elements of the package">Elements</HeaderCell>
          <HeaderCell align="center">To improve</HeaderCell>
        </div>
        {!isFiltered && packages.length > 1 && (
          <div role="row" style={{ display: 'contents' }}>
            <div role="cell" style={{ ...CELL, fontWeight: 600 }}>All packages</div>
            {METRICS.map((m, i) => <MatrixCell key={m.key} value={m.key === 'overallScore' ? report.overall : average(report.packages, m.key)} emphasized={i === METRICS.length - 1} />)}
            <CountCell>{report.totalEntities}</CountCell>
            <FindingsCell count={report.findings.length} label="the whole model" onOpen={() => onFindings()} />
          </div>
        )}
        {packages.map((pkg) => (
          <MatrixRow key={pkg.name} pkg={pkg} expanded={expanded === pkg.name} onToggle={() => onExpand(expanded === pkg.name ? null : pkg.name)} onFindings={() => onFindings(pkg.name)} />
        ))}
      </div>
    </div>
  );
}

const CELL: React.CSSProperties = { padding: '0 10px', minHeight: 'var(--row-height, 36px)', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--border)' };

const CountCell = ({ children }: { children: React.ReactNode }) => (
  <div role="cell" className="mono" style={{ ...CELL, justifyContent: 'center', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>{children}</div>
);

const FindingsCell = ({ count, label, onOpen }: { count: number; label: string; onOpen: () => void }) => (
  <div role="cell" style={{ ...CELL, justifyContent: 'center', fontSize: 'var(--fs-sm)' }}>
    {count === 0
      ? <span style={{ color: 'var(--text-muted)' }}>Nothing</span>
      : <button type="button" className={linkClass} style={{ color: 'var(--accent)' }} aria-label={`Show ${count} things to improve in ${label}`} onClick={onOpen}>{count}</button>}
  </div>
);

const HeaderCell = ({
  children,
  align = 'left',
  title,
  emphasized,
}: {
  children: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  title?: string;
  emphasized?: boolean;
}) => (
  <div
    role="columnheader"
    title={title}
    style={{
      padding: '7px 10px',
      fontSize: 'var(--fs-sm)',
      fontWeight: 600,
      textTransform: 'uppercase',
      letterSpacing: '0.03em',
      color: emphasized ? 'var(--text)' : 'var(--text-muted)',
      background: emphasized ? 'var(--meta-bg)' : 'var(--bg-subtle)',
      borderBottom: '1px solid var(--border-strong)',
      borderLeft: emphasized ? '1px dashed var(--meta-border)' : undefined,
      textAlign: align,
    }}
  >
    {children}
  </div>
);

interface MatrixRowProps {
  pkg: PackageQuality;
  expanded: boolean;
  onToggle: () => void;
  onFindings: () => void;
}

const MatrixRow = ({ pkg, expanded, onToggle, onFindings }: MatrixRowProps) => (
  <>
    <div role="row" style={{ display: 'contents' }}>
      <div role="cell" style={{ ...CELL, gap: 2, padding: '0 10px 0 2px' }}>
        <button type="button" className="inline-flex items-center justify-center shrink-0 w-6 h-6 max-sm:w-11 max-sm:h-11" aria-expanded={expanded} aria-label={`Elements of ${pkg.name}`} onClick={onToggle}>
          <Icon name="chevron" size={10} style={{ transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)', color: 'var(--text-muted)', transition: 'transform var(--dur-fast)' }} />
        </button>
        <Link to={`/packages/${pkg.name}`} className="mono truncate hover:underline" style={{ color: 'var(--text)', fontWeight: 500 }}>{pkg.name}</Link>
      </div>
      {METRICS.map((m, i) => <MatrixCell key={m.key} value={pkg[m.key]} emphasized={i === METRICS.length - 1} />)}
      <CountCell>{pkg.entityCount}</CountCell>
      <FindingsCell count={pkg.findingCount} label={pkg.name} onOpen={onFindings} />
    </div>
    {expanded && (
      <div role="row" style={{ gridColumn: '1 / -1', padding: '8px 12px 14px 28px', background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border)' }}>
        <div role="cell">
          {pkg.entities.length > 0 ? <ElementBreakdown pkgName={pkg.name} elements={pkg.entities} /> : <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>This package is empty.</span>}
        </div>
      </div>
    )}
  </>
);

interface MatrixCellProps {
  value: number;
  emphasized?: boolean;
}

const MatrixCell = ({ value, emphasized }: MatrixCellProps) => {
  const tone = scoreTone(value);
  return (
    <div
      role="cell"
      className="sdd-cell"
      style={{
        padding: '0 10px',
        height: 'var(--row-height, 36px)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 3,
        borderBottom: '1px solid var(--border)',
        borderLeft: emphasized ? '1px dashed var(--meta-border)' : undefined,
        background: emphasized ? 'var(--meta-bg)' : undefined,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span
          className="mono"
          style={{
            fontSize: 'var(--fs-sm)',
            color: 'var(--text)',
            fontWeight: 500,
            minWidth: 38,
            textAlign: 'right',
          }}
        >
          {value}%
        </span>
        <div
          aria-hidden
          style={{
            flex: 1,
            height: 6,
            background: 'var(--bg-subtle)',
            borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.max(0, Math.min(100, value))}%`,
              height: '100%',
              background: `var(--${tone})`,
              transition: 'width var(--dur-med)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

const Mark = ({ ok, yes, no, tone = 'danger' }: { ok: boolean; yes: string; no: string; tone?: 'danger' | 'warning' }) => <Chip tone={ok ? 'success' : tone} soft>{ok ? yes : no}</Chip>;

const ElementBreakdown = ({ pkgName, elements }: { pkgName: string; elements: ElementQuality[] }) => (
  <table className="table table-sm w-full" style={{ fontSize: 'var(--fs-sm)', background: 'transparent' }}>
    <thead>
      <tr>
        <BreakdownTh>Element</BreakdownTh>
        <BreakdownTh>Kind</BreakdownTh>
        <BreakdownTh>Description</BreakdownTh>
        <BreakdownTh>Attributes described</BreakdownTh>
        <BreakdownTh>Correct</BreakdownTh>
        <BreakdownTh>Linked</BreakdownTh>
        <BreakdownTh align="right">Score</BreakdownTh>
      </tr>
    </thead>
    <tbody>
      {elements.map((e) => (
        <tr key={e.uuid}>
          <td><Link to={elementPage(e, pkgName)} className={linkClass} style={{ color: 'var(--accent)' }}>{e.name}</Link></td>
          <td>{kindLabel(e.metaclass)}</td>
          <td><Mark ok={e.descriptionFilled} yes="Yes" no="Missing" /></td>
          <td>{e.attributeCount === 0 ? <span style={{ color: 'var(--text-muted)' }}>None to describe</span> : <span className="mono">{e.attributeDescriptionRate}%</span>}</td>
          <td><Mark ok={e.stereotypeCompliant} yes="Yes" no="To check" tone="warning" /></td>
          <td><Mark ok={e.hasRelationships} yes="Yes" no="No" /></td>
          <td style={{ textAlign: 'right' }}><Chip tone={scoreTone(e.score)} soft><span className="mono">{e.score}%</span></Chip></td>
        </tr>
      ))}
    </tbody>
  </table>
);

const BreakdownTh = ({
  children,
  align = 'left',
}: { children: React.ReactNode; align?: 'left' | 'right' | 'center' }) => (
  <th
    style={{
      padding: '4px 8px',
      fontSize: 'var(--fs-xs)',
      textTransform: 'uppercase',
      letterSpacing: '0.03em',
      fontWeight: 600,
      color: 'var(--text-muted)',
      borderBottom: '1px solid var(--border)',
      background: 'transparent',
      textAlign: align,
    }}
  >
    {children}
  </th>
);
