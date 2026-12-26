import { useEffect, useState } from 'react';
import { useIgnoreOpeningClick } from './useIgnoreOpeningClick';
import type { EntityKind, Stereotype } from '../../types';
import { KIND_LABELS, stereotypeFitsKind } from '../../utils/uml';
import { stereotypeApi } from '../../services/api';

interface CreateEntityModalProps {
  /** Pre-selected package. If only one option, selector is disabled. */
  packageOptions: string[];
  defaultPackage: string;
  onConfirm: (data: { packageName: string; name: string; description: string; stereotype?: string; kind?: EntityKind }) => void;
  onCancel: () => void;
  /** Why the last attempt failed; the form stays open so nothing is lost. */
  error?: string | null;
  /** A save is in flight; blocks a second one. */
  saving?: boolean;
}

export default function CreateEntityModal({
  packageOptions,
  defaultPackage,
  onConfirm,
  onCancel,
  error,
  saving = false,
}: CreateEntityModalProps) {
  const ignoreOpeningClick = useIgnoreOpeningClick();
  const [packageName, setPackageName] = useState(defaultPackage || packageOptions[0] || '');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [stereotype, setStereotype] = useState<string>('');
  const [kind, setKind] = useState<EntityKind>('class');
  const [stereotypes, setStereotypes] = useState<Stereotype[]>([]);

  useEffect(() => {
    stereotypeApi.getAll('entity').then(setStereotypes).catch(() => {});
  }, []);

  const trimmedName = name.trim();
  const canSubmit = !!packageName && !!trimmedName;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      packageName,
      name: trimmedName,
      description: description.trim(),
      stereotype: stereotype || undefined,
      kind: kind === 'class' ? undefined : kind,
    });
  };

  const onlyOnePackage = packageOptions.length <= 1;

  return (
    <dialog className="modal modal-open" style={{ zIndex: 9999 }} onClickCapture={ignoreOpeningClick}>
      <div className="modal-box max-w-md">
        <h3 className="font-bold text-lg">Create Entity</h3>
        <p className="text-sm text-base-content/70 mt-1">
          Attribute editing happens on the entity details page after creation.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="form-control">
            <label className="label"><span className="label-text">Package</span></label>
            <select
              className="select select-bordered"
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              disabled={onlyOnePackage}
            >
              {packageOptions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">Name *</span></label>
            <input
              type="text"
              className="input input-bordered font-mono"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Customer"
              autoFocus
              required
            />
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">Description</span></label>
            <textarea
              className="textarea textarea-bordered"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>

          <div className="form-control">
            <label className="label" htmlFor="new-entity-kind"><span className="label-text">Kind</span></label>
            <select
              id="new-entity-kind"
              className="select select-bordered"
              value={kind}
              onChange={(e) => {
                const next = e.target.value as EntityKind;
                setKind(next);
                const current = stereotypes.find((s) => s.id === stereotype);
                if (current && !stereotypeFitsKind(current, next)) setStereotype('');
              }}
            >
              {Object.entries(KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <div className="form-control">
            <label className="label" htmlFor="new-entity-stereotype"><span className="label-text">Stereotype</span></label>
            <select
              id="new-entity-stereotype"
              className="select select-bordered"
              value={stereotype}
              onChange={(e) => setStereotype(e.target.value)}
            >
              <option value="">(none)</option>
              {stereotypes.filter((s) => stereotypeFitsKind(s, kind)).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-error bg-error/10 px-3 py-2 text-sm text-base-content">
              <span>Entity was not created. {error.replace(/\.$/, '')}.</span>
            </div>
          )}

          <div className="modal-action">
            <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!canSubmit || saving}>{saving ? 'Creating...' : 'Create'}</button>
          </div>
        </form>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button onClick={onCancel}>close</button>
      </form>
    </dialog>
  );
}
