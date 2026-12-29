/** The details of an actor, use case, component, artifact or node: what it says about others and they about it. */
import { useState } from 'react';
import { Only } from '../../hooks/useCanEdit';
import { Link } from '../../navigation';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { model as modelAccess } from '../../model/access';
import type { SystemElement, SystemModel } from '../../types/system';
import type { TypeRef } from '../../types/uml';
import { urlIn, within, type Area } from '../../utils/areas';
import { errorText } from '../../utils/errorText';
import { KIND_LABEL, linkedTo, linksOf, LISTS, usersOf, VIEW_OF } from '../../utils/system';
import { VERSIONS_CHANGED } from '../../utils/versionLinks';
import { Button, Icon, Modal } from '../ui';
import SystemForm from './SystemForm';

interface SystemPanelProps {
  model: SystemModel;
  element: SystemElement;
  area: Area;
  onSelect: (id: string | undefined) => void;
  /** The model has to be read again. */
  onChanged: () => Promise<void>;
  /** Over a diagram, rather than beside a table. */
  floating?: boolean;
}

const target = 'link inline-flex items-center min-h-6 max-sm:min-h-11 text-left break-words';

export default function SystemPanel({ model, element, area, onSelect, onChanged, floating }: SystemPanelProps) {
  const compact = useCompactScreen();
  const [open, setOpen] = useState<'edit' | 'delete'>();
  const known = new Map(model.elements.map((e) => [e.id, e]));
  const kind = KIND_LABEL[element.metaclass];
  const links = linksOf(element.metaclass);

  const reference = (ref: TypeRef) => {
    if (ref.id && known.has(ref.id)) return <button type="button" className={target} onClick={() => onSelect(ref.id)}>{ref.name}</button>;
    if (!ref.id || !ref.package) return <span>{ref.name} <span style={{ color: 'var(--danger)' }}>doesn't exist</span></span>;
    return <Link className={target} to={within({ area }, `/packages/${ref.package}/entities/${encodeURIComponent(ref.owner ?? ref.name)}`)}>{ref.name}</Link>;
  };
  const list = (label: string, items: TypeRef[] | undefined) => (items && items.length > 0 ? (
    <section key={label}>
      <h3 className="m-0" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>{label}</h3>
      <ul className="list-none m-0 p-0">{items.map((r, i) => <li key={r.id ?? i}>{reference(r)}</li>)}</ul>
    </section>
  ) : null);
  const linked = linkedTo(model, element.id).flatMap((id) => known.get(id) ?? []);

  return (
    <aside
      aria-label={`Details of ${element.name}`}
      className={`overflow-y-auto p-4 flex flex-col gap-4 ${compact ? `${floating ? 'absolute' : 'fixed'} z-40 inset-x-0 bottom-0 h-1/2 rounded-t-2xl` : floating ? 'absolute z-40 right-0 inset-y-0 w-80' : 'w-80 shrink-0'}`}
      style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', fontSize: 'var(--fs-sm)', color: 'var(--text)' }}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <h2 className="m-0 min-w-0 break-words" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600, fontStyle: element.isAbstract ? 'italic' : undefined }}>{element.name}</h2>
          <button type="button" className="btn btn-ghost btn-xs btn-square max-sm:h-11 max-sm:w-11" aria-label="Close details" onClick={() => onSelect(undefined)}><Icon name="close" size={14} /></button>
        </div>
        <p className="m-0" style={{ color: 'var(--text-muted)' }}>{element.isAbstract ? `Abstract ${kind.toLowerCase()}` : kind} in {element.package}{element.stereotypes?.length ? `, «${element.stereotypes.join(', ')}»` : ''}</p>
        {element.description && <p className="m-0 mt-2 whitespace-pre-line">{element.description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Only may="system.save"><Button size="sm" variant="primary" icon="edit" className="max-sm:min-h-11" onClick={() => setOpen('edit')}>Edit</Button></Only>
        <Only may="system.delete"><Button size="sm" icon="close" className="max-sm:min-h-11" onClick={() => setOpen('delete')}>Delete…</Button></Only>
        {area === 'tables' && <Link className="link inline-flex items-center min-h-6 max-sm:min-h-11" to={urlIn('diagrams', { package: element.package, view: VIEW_OF[element.metaclass], of: element.id })}>Show in diagram</Link>}
      </div>
      {links && list(links.label, linked)}
      {LISTS[element.metaclass].map(({ key, label }) => list(label, element[key]))}
      {element.extends && element.extends.length > 0 && (
        <section>
          <h3 className="m-0" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Extends</h3>
          <ul className="list-none m-0 p-0">
            {element.extends.map((x, i) => <li key={i}>{reference(x.extendedCase)}{x.extensionPoint && <> at {x.extensionPoint}</>}{x.condition && <span style={{ color: 'var(--text-muted)' }}>, when {x.condition}</span>}</li>)}
          </ul>
        </section>
      )}
      {element.extensionPoints && element.extensionPoints.length > 0 && (
        <section>
          <h3 className="m-0" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Extension points</h3>
          <p className="m-0">{element.extensionPoints.join(', ')}</p>
        </section>
      )}
      {usersOf(model, element.id).map(({ label, elements }) => list(label, elements))}

      {open === 'edit' && <SystemForm model={model} metaclass={element.metaclass} element={element} onClose={() => setOpen(undefined)} onSaved={async () => { await onChanged(); setOpen(undefined); }} />}
      {open === 'delete' && <Delete model={model} element={element} onClose={() => setOpen(undefined)} onDeleted={async () => { onSelect(undefined); await onChanged(); }} />}
    </aside>
  );
}

function Delete({ model, element, onClose, onDeleted }: { model: SystemModel; element: SystemElement; onClose: () => void; onDeleted: () => Promise<void> }) {
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const users = [...new Set([...usersOf(model, element.id).flatMap((u) => u.elements.map((e) => e.name)), ...linkedTo(model, element.id).flatMap((id) => model.elements.find((e) => e.id === id)?.name ?? [])])];
  const remove = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await modelAccess().save('system.delete', [element.id]);
      window.dispatchEvent(new Event(VERSIONS_CHANGED));
      await onDeleted();
    } catch (e) {
      setError(errorText(e, 'It could not be deleted. Check that the server is running and try again.'));
      setBusy(false);
    }
  };
  return (
    <Modal open title={`Delete ${element.name}?`} onClose={onClose}>
      <p className="m-0">{users.length > 0
        ? <>Also removed: its relations with {users.slice(0, 6).join(', ')}{users.length > 6 ? ` and ${users.length - 6} more` : ''}. These stay in the model.</>
        : 'Nothing refers to it.'} This can't be undone here.</p>
      {error && <p role="alert" className="m-0" style={{ color: 'var(--danger)' }}>{error}</p>}
      <div className="flex justify-end gap-2">
        <Button className="max-sm:min-h-11" onClick={onClose}>Keep it</Button>
        <Button variant="danger" className="max-sm:min-h-11" disabled={isBusy} onClick={() => void remove()}>{isBusy ? 'Deleting…' : `Delete ${KIND_LABEL[element.metaclass].toLowerCase()}`}</Button>
      </div>
    </Modal>
  );
}
