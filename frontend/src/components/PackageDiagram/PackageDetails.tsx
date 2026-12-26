/** Beside the package diagram: one package, where to go from it, and what it needs or is needed by. */
import { Link } from 'react-router-dom';
import type { PackageDependency } from '../../types/uml';
import { urlIn } from '../../utils/areas';
import { Button, Icon } from '../ui';
import { countOf, entitiesOf, type PackageGraph, type PackageNode } from './packageGraph';

const KINDS = { association: 'association', generalization: 'extends', realization: 'implements', type: 'type', behavior: 'behaviour' };

interface PackageDetailsProps {
  node: PackageNode;
  graph: PackageGraph;
  /** The other package of the dependency to show open. */
  openDependency?: string;
  onSelect: (name: string) => void;
  onClose: () => void;
  compact: boolean;
}

function Dependencies({ title, none, list, other, open, onSelect }: {
  title: string;
  none: string;
  list: PackageDependency[];
  other: 'from' | 'to';
  open?: string;
  onSelect: (name: string) => void;
}) {
  return (
    <section>
      <h4 className="m-0 mb-1" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>{title}</h4>
      {list.length === 0 && <p className="m-0" style={{ color: 'var(--text-muted)' }}>{none}</p>}
      {list.map((d) => (
        <details key={`${d[other]}-${open === d[other]}`} open={open === d[other]}>
          <summary className="cursor-pointer py-1 max-sm:py-3">
            <span className="font-mono">{d[other]}</span>{' '}
            <span style={{ color: 'var(--text-muted)' }}>{countOf(d.count, 'use')}</span>
          </summary>
          <ul className="list-none m-0 pl-4 pb-2 flex flex-col gap-1">
            {d.uses.map((u, i) => (
              <li key={i} className="break-words">
                <span className="font-mono">{u.from}</span> → <span className="font-mono">{u.to}</span>{' '}
                <span style={{ color: 'var(--text-muted)' }}>{KINDS[u.kind]}</span>
              </li>
            ))}
            {d.count > d.uses.length && <li style={{ color: 'var(--text-muted)' }}>and {d.count - d.uses.length} more</li>}
            <li><button type="button" className="link max-sm:min-h-11" onClick={() => onSelect(d[other])}>Show {d[other]}</button></li>
          </ul>
        </details>
      ))}
    </section>
  );
}

export default function PackageDetails({ node, graph, openDependency, onSelect, onClose, compact }: PackageDetailsProps) {
  const place = { package: node.name };
  const link = 'inline-flex items-center gap-1.5 min-h-6 max-sm:min-h-11';
  return (
    <aside
      aria-label={`Details of ${node.name}`}
      className={`absolute z-40 overflow-y-auto p-4 flex flex-col gap-4 ${compact ? 'inset-x-0 bottom-0 h-1/2 rounded-t-2xl' : 'right-0 inset-y-0 w-80'}`}
      style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', fontSize: 'var(--fs-sm)', color: 'var(--text)' }}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <h3 className="m-0 min-w-0 break-words" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{node.name}</h3>
          <button type="button" className="btn btn-ghost btn-xs btn-square max-sm:h-11 max-sm:w-11" aria-label="Close details" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>
        {node.description && <p className="m-0 mt-1" style={{ color: 'var(--text-muted)' }}>{node.description}</p>}
        <p className="m-0 mt-1">
          {[entitiesOf(node), node.caseCount > 0 && countOf(node.caseCount, 'case'), node.inside.length > 0 && countOf(node.inside.length, 'sub-package')].filter(Boolean).join(', ')}
        </p>
      </div>
      <div className="flex flex-col gap-2 items-start">
        <Link to={urlIn('diagrams', place)}><Button variant="primary" size="md" icon="diagram" tabIndex={-1}>Open its diagram</Button></Link>
        <div className="flex flex-wrap gap-x-4 gap-y-1" style={{ color: 'var(--accent)' }}>
          <Link className={link} to={urlIn('tables', place)}><Icon name="table" size={13} />List its entities</Link>
          <Link className={link} to={`/packages/${node.name}`}><Icon name="folder" size={13} />Open package page</Link>
        </div>
      </div>
      <Dependencies title="Depends on" none="No other package." other="to" open={openDependency} onSelect={onSelect} list={graph.dependencies.filter((d) => d.from === node.name)} />
      <Dependencies title="Used by" none="No other package." other="from" onSelect={onSelect} list={graph.dependencies.filter((d) => d.to === node.name)} />
    </aside>
  );
}
