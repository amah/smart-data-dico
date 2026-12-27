import { useState } from 'react';
import { useIgnoreOpeningClick } from './useIgnoreOpeningClick';
import { defaultEndName } from './defaultEndName';
import { Cardinality, type AggregationKind } from '../../types';
import { parseMultiplicity } from '../../utils/uml';
import MultiplicityInput from '../MultiplicityInput';

export interface NewRelationship {
  description: string;
  sourceMultiplicity: string;
  targetMultiplicity: string;
  /** The source's own field for the target, e.g. `items` on Order. */
  sourceField: string;
  /** The target's own field for the source, e.g. `order` on OrderItem. */
  targetField: string;
  /** Set when the source is the whole. */
  sourceAggregation?: AggregationKind;
}

const cardinalityOf = (multiplicity: string): Cardinality =>
  ((parseMultiplicity(multiplicity)?.upper ?? 1) > 1 ? Cardinality.MANY : Cardinality.ONE);

interface CreateRelationshipModalProps {
  sourceLabel: string;
  targetLabel: string;
  onConfirm: (data: NewRelationship) => void;
  onCancel: () => void;
  /** Why the last attempt failed; the form stays open so nothing is lost. */
  error?: string | null;
  /** A save is in flight; blocks a second one. */
  saving?: boolean;
}

export default function CreateRelationshipModal({
  sourceLabel,
  targetLabel,
  onConfirm,
  onCancel,
  error,
  saving = false,
}: CreateRelationshipModalProps) {
  const ignoreOpeningClick = useIgnoreOpeningClick();
  const [description, setDescription] = useState(`${sourceLabel} to ${targetLabel}`);
  const [sourceMultiplicity, setSourceMultiplicity] = useState('1');
  const [targetMultiplicity, setTargetMultiplicity] = useState('*');
  const [aggregation, setAggregation] = useState<AggregationKind>('none');
  // A field is named after the entity it leads to.
  const [sourceField, setSourceField] = useState(defaultEndName(targetLabel, Cardinality.MANY));
  const [targetField, setTargetField] = useState(defaultEndName(sourceLabel, Cardinality.ONE));
  const valid = !!parseMultiplicity(sourceMultiplicity) && !!parseMultiplicity(targetMultiplicity);

  // Follow one/many in a field name the user has not changed.
  const changeSource = (next: string) => {
    if (targetField === defaultEndName(sourceLabel, cardinalityOf(sourceMultiplicity))) setTargetField(defaultEndName(sourceLabel, cardinalityOf(next)));
    setSourceMultiplicity(next);
  };
  const changeTarget = (next: string) => {
    if (sourceField === defaultEndName(targetLabel, cardinalityOf(targetMultiplicity))) setSourceField(defaultEndName(targetLabel, cardinalityOf(next)));
    setTargetMultiplicity(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onConfirm({
      description,
      sourceMultiplicity: sourceMultiplicity.trim(),
      targetMultiplicity: targetMultiplicity.trim(),
      sourceField: sourceField.trim(),
      targetField: targetField.trim(),
      ...(aggregation !== 'none' && { sourceAggregation: aggregation }),
    });
  };

  return (
    <dialog className="modal modal-open" style={{ zIndex: 9999 }} onClickCapture={ignoreOpeningClick}>
      <div className="modal-box max-w-md">
        <h3 className="font-bold text-lg">Create Relationship</h3>
        <p className="text-sm text-base-content/70 mt-1">
          <span className="font-mono font-bold">{sourceLabel}</span>
          {' → '}
          <span className="font-mono font-bold">{targetLabel}</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="form-control">
            <label className="label"><span className="label-text">Description</span></label>
            <input
              type="text"
              className="input input-bordered"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="form-control">
              <span className="label label-text">Field on {sourceLabel}</span>
              <input
                type="text"
                className="input input-bordered input-sm font-mono"
                value={sourceField}
                onChange={(e) => setSourceField(e.target.value)}
              />
            </label>
            <label className="form-control">
              <span className="label label-text">Field on {targetLabel}</span>
              <input
                type="text"
                className="input input-bordered input-sm font-mono"
                value={targetField}
                onChange={(e) => setTargetField(e.target.value)}
              />
            </label>
            <label className="form-control">
              <span className="label label-text">How many {sourceLabel}</span>
              <MultiplicityInput className="input input-bordered input-sm font-mono" value={sourceMultiplicity} onChange={changeSource} />
            </label>
            <label className="form-control">
              <span className="label label-text">How many {targetLabel}</span>
              <MultiplicityInput className="input input-bordered input-sm font-mono" value={targetMultiplicity} onChange={changeTarget} />
            </label>
          </div>
          <p className="text-xs text-base-content/70">Leave a field empty when that entity can't reach the other.</p>

          <label className="form-control">
            <span className="label label-text">Aggregation</span>
            <select className="select select-bordered" value={aggregation} onChange={(e) => setAggregation(e.target.value as AggregationKind)}>
              <option value="none">None: a plain association</option>
              <option value="shared">Aggregation: {sourceLabel} groups {targetLabel}</option>
              <option value="composite">Composition: {sourceLabel} owns {targetLabel}</option>
            </select>
          </label>

          <div className="text-center text-sm text-base-content/70 font-mono">
            {sourceField && <div>{sourceLabel}.{sourceField} → {targetLabel} [{targetMultiplicity}]</div>}
            {targetField && <div>{targetLabel}.{targetField} → {sourceLabel} [{sourceMultiplicity}]</div>}
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-error bg-error/10 px-3 py-2 text-sm text-base-content">
              <span>Relationship was not created. {error.replace(/\.$/, '')}.</span>
            </div>
          )}

          <div className="modal-action">
            <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving || !valid}>{saving ? 'Creating...' : 'Create'}</button>
          </div>
        </form>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button onClick={onCancel}>close</button>
      </form>
    </dialog>
  );
}
