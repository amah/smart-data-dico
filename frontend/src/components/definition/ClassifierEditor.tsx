/**
 * What a class is, edited on the UML model itself: its kind, supertypes,
 * interfaces and literals, and a block of fields for each of its stereotypes.
 * Nothing is written until Save, which sends only what changed.
 */
import { useMemo, useState } from 'react';
import type { Entity } from '../../types';
import type { ClassifierPatch, StereotypeList, UmlClassifier } from '../../types/uml';
import { apiErrorDetail } from '../../utils/apiErrorDetail';
import { choicesFor, formOf, metaclassOf, patchOf, titleOf, type ClassifierForm, type Tags } from '../../utils/classifierForm';
import { canBeAbstract, entityResolver, possibleParents, refsOfKind } from '../../utils/entityDefinition';
import { KIND_LABELS, type EntityKind } from '../../utils/uml';
import { Button } from '../ui';
import { Field, fieldStyle } from '../ui/Field';
import { asOption, hint, Literals, RefList } from './parts';
import { FreeValues, StereotypeBlock } from './StereotypeBlock';
import { useDraft } from './useDraft';

interface Props {
  entity: Entity;
  classifier: UmlClassifier;
  /** Every entity of the project, to choose supertypes and interfaces from. */
  all: Entity[];
  list: StereotypeList;
  onSave: (patch: ClassifierPatch) => Promise<void>;
}

const isUsed = (tags: Tags | undefined) => Object.values(tags ?? {}).some((v) => v !== undefined);

export default function ClassifierEditor({ entity, classifier, all, list, onSave }: Props) {
  const saved = useMemo(() => formOf(classifier), [classifier]);
  const { draft, setDraft, ownSave } = useDraft<ClassifierForm>(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolve = useMemo(() => entityResolver(all), [all]);
  const nameOf = (ref: string) => resolve(ref)?.name ?? ref;
  const parents = useMemo(() => possibleParents(entity, draft.kind, all, resolve), [entity, draft.kind, all, resolve]);
  const interfaces = useMemo(() => all.filter((e) => e.kind === 'interface' && e.uuid !== entity.uuid), [all, entity.uuid]);
  const definitions = useMemo(() => new Map(list.stereotypes.map((s) => [s.key, s])), [list]);

  const set = (change: Partial<ClassifierForm>) => { setDraft((d) => ({ ...d, ...change })); setError(null); };
  const setTags = (key: string, tags: Tags | undefined) => {
    const { [key]: _, ...others } = draft.applied;
    set({ applied: tags ? { ...draft.applied, [key]: tags } : others });
  };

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

  const blocks = Object.keys(draft.applied).filter((key) => key !== list.freeKey);
  const removed = Object.keys(saved.applied).filter((key) => key !== list.freeKey && !draft.applied[key]);
  const choices = choicesFor(list, draft.kind, draft.applied);
  const name = (key: string) => { const d = definitions.get(key); return d ? titleOf(d) : key; };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await ownSave(() => onSave(patch));
    } catch (err) {
      setError(apiErrorDetail(err) ?? 'The server could not be reached. Check that it is running, then try again.');
    } finally {
      setSaving(false);
    }
  };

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

      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600 }}>Stereotypes</h2>
          {choices.length > 0 && (
            <select aria-label="Add a stereotype" style={{ ...fieldStyle, maxWidth: 240 }} value="" onChange={(e) => setTags(e.target.value, saved.applied[e.target.value] ?? {})}>
              <option value="">Add a stereotype…</option>
              {choices.map(([profile, options]) => (
                <optgroup key={profile} label={profile}>
                  {options.map((s) => <option key={s.key} value={s.key} title={s.description}>{titleOf(s)}</option>)}
                </optgroup>
              ))}
            </select>
          )}
        </div>
        {removed.map((key) => (
          <p key={key} role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px', fontSize: 'var(--fs-sm)' }}>
            {name(key)}{isUsed(saved.applied[key]) ? ' and its values are' : ' is'} removed when you save.
            <Button size="sm" variant="ghost" onClick={() => setTags(key, saved.applied[key])}>Keep {name(key)}</Button>
          </p>
        ))}
        {blocks.map((key) => (
          <StereotypeBlock key={key} stereotypeKey={key} definition={definitions.get(key)} tags={draft.applied[key]}
            fits={definitions.get(key)?.metaclasses.includes(metaclassOf(draft.kind)) ?? true}
            onChange={(tags) => setTags(key, tags)} onRemove={() => setTags(key, undefined)} />
        ))}
        <FreeValues tags={draft.applied[list.freeKey] ?? {}} onChange={(tags) => setTags(list.freeKey, isUsed(tags) || saved.applied[list.freeKey] ? tags : undefined)} />
      </div>

      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--fs-sm)', margin: 0 }}>Not saved. {error}</p>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Button variant="primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</Button>
        <Button variant="ghost" disabled={!dirty || saving} onClick={() => { setDraft(saved); setError(null); }}>Discard</Button>
        {dirty && !saving && <span style={hint}>Unsaved changes</span>}
      </div>
    </div>
  );
}
