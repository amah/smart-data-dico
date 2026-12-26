/**
 * What a class is, edited on the UML model itself: its kind, supertypes,
 * interfaces and literals, and a block of fields for each of its stereotypes.
 * Nothing is written until Save, which sends only what changed.
 */
import { useMemo } from 'react';
import type { Entity } from '../../types';
import type { ClassifierPatch, StereotypeList, UmlClassifier } from '../../types/uml';
import { formOf, metaclassOf, patchOf, type ClassifierForm } from '../../utils/classifierForm';
import { canBeAbstract, entityResolver, possibleParents, refsOfKind } from '../../utils/entityDefinition';
import { KIND_LABELS, type EntityKind } from '../../utils/uml';
import { Field, fieldStyle } from '../ui/Field';
import { asOption, Literals, RefList, SaveBar } from './parts';
import { StereotypesForm } from './StereotypesForm';
import { useDraft, useSaving } from './useDraft';

interface Props {
  entity: Entity;
  classifier: UmlClassifier;
  /** Every entity of the project, to choose supertypes and interfaces from. */
  all: Entity[];
  list: StereotypeList;
  onSave: (patch: ClassifierPatch) => Promise<void>;
}

export default function ClassifierEditor({ entity, classifier, all, list, onSave }: Props) {
  const saved = useMemo(() => formOf(classifier), [classifier]);
  const { draft, setDraft, ownSave } = useDraft<ClassifierForm>(saved);
  const { saving, error, setError, run } = useSaving();

  const resolve = useMemo(() => entityResolver(all), [all]);
  const nameOf = (ref: string) => resolve(ref)?.name ?? ref;
  const parents = useMemo(() => possibleParents(entity, draft.kind, all, resolve), [entity, draft.kind, all, resolve]);
  const interfaces = useMemo(() => all.filter((e) => e.kind === 'interface' && e.uuid !== entity.uuid), [all, entity.uuid]);

  const set = (change: Partial<ClassifierForm>) => { setDraft((d) => ({ ...d, ...change })); setError(null); };

  // What the new kind can't have goes with it.
  const wanted = useMemo((): ClassifierForm => ({
    ...draft,
    isAbstract: draft.isAbstract && canBeAbstract(draft.kind),
    extends: refsOfKind(draft.extends, draft.kind, resolve),
    implements: draft.kind === 'class' ? refsOfKind(draft.implements, 'interface', resolve) : [],
    literals: draft.kind === 'enumeration' ? draft.literals : [],
  }), [draft, resolve]);
  const patch = useMemo(() => patchOf(saved, wanted), [saved, wanted]);
  const dirty = Object.keys(patch).length > 0;

  const save = () => run(() => ownSave(() => onSave(patch)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
        <Field label="Kind">
          <select style={{ ...fieldStyle, width: 160 }} value={draft.kind} onChange={(e) => set({ kind: e.target.value as EntityKind })}>
            {Object.entries(KIND_LABELS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select>
        </Field>
        {canBeAbstract(draft.kind) && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, fontSize: 'var(--fs-sm)' }}>
            <input type="checkbox" checked={draft.isAbstract} onChange={(e) => set({ isAbstract: e.target.checked })} />
            Abstract
          </label>
        )}
      </div>
      <RefList label="Extends" addLabel="Add a supertype" refs={wanted.extends} options={parents.map(asOption)} nameOf={nameOf} onChange={(refs) => set({ extends: refs })} />
      {draft.kind === 'class' && (
        <RefList label="Implements" addLabel="Add an interface" refs={wanted.implements} options={interfaces.map(asOption)} nameOf={nameOf} onChange={(refs) => set({ implements: refs })} />
      )}
      {draft.kind === 'enumeration' && <Literals value={draft.literals} onChange={(literals) => set({ literals })} />}

      <StereotypesForm list={list} metaclass={metaclassOf(draft.kind)} heading saved={saved.applied} applied={draft.applied} onChange={(applied) => set({ applied })} />

      <SaveBar dirty={dirty} saving={saving} error={error} onSave={() => void save()} onDiscard={() => { setDraft(saved); setError(null); }} />
    </div>
  );
}
