/** In the details panel of a table row: the same entity in a diagram, or its own page. */
import { Link } from 'react-router-dom';
import { urlIn } from '../utils/areas';
import { Icon } from './ui';

interface ElementLinksProps {
  package: string;
  entity?: string;
}

export default function ElementLinks({ package: pkg, entity }: ElementLinksProps) {
  const page = `/packages/${pkg}${entity ? `/entities/${entity}` : ''}`;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1" style={{ fontSize: 'var(--fs-sm)' }}>
      {[
        { to: page, icon: 'folder' as const, label: entity ? 'Open entity page' : 'Open package page' },
        { to: urlIn('diagrams', { package: pkg, entity: entity ? { package: pkg, name: entity } : undefined }), icon: 'diagram' as const, label: 'Show in diagram' },
        ...(entity ? [] : [{ to: urlIn('tables', { package: pkg }), icon: 'table' as const, label: 'List its entities' }]),
      ].map((l) => (
        <Link key={l.label} to={l.to} className="inline-flex items-center gap-1.5 min-h-6 max-sm:min-h-11" style={{ color: 'var(--accent)' }}>
          <Icon name={l.icon} size={13} />{l.label}
        </Link>
      ))}
    </div>
  );
}
