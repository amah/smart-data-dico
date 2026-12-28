/**
 * What an entity is, in UML terms: its kind, stereotypes, supertypes, interfaces
 * and literals, with its metadata. Nothing is written until Save.
 */
import { useMemo, useState } from 'react';
import type { Entity, Stereotype } from '../types';
import { apiErrorDetail } from '../utils/apiErrorDetail';
import {
  applyDefinition, canBeAbstract, definitionOf, entityResolver, possibleParents, refsOfKind, type EntityDefinition,
} from '../utils/entityDefinition';
import { KIND_LABELS, stereotypeFitsKind, type EntityKind } from '../utils/uml';
import MetadataEditor from './MetadataEditor';
import { asOption, Group, hint, Literals, RefList } from './definition/parts';
import { useDraft } from './definition/useDraft';
import { Button } from './ui';
import { Field, fieldStyle } from './ui/Field';

interface Props {
  entity: Entity;
  /** Every entity of the project, to choose supertypes and interfaces from. */
  all: Entity[];
  stereotypes: Stereotype[];
  onSave: (next: Entity) => Promise<void>;
}

export default function EntityDefinitionEditor({ entity, all, stereotypes, onSave }: Props) {
  const saved = useMemo(() => definitionOf(entity), [entity]);
  const { draft, setDraft, ownSave } = useDraft<EntityDefinition>(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolve = useMemo(() => entityResolver(all), [all]);
  const parentOptions = useMemo(() => possibleParents(entity, draft.kind, all, resolve), [entity, draft.kind, all, resolve]);
  const interfaceOptions = useMemo(() => all.filter((e) => e.kind === 'interface' && e.uuid !== entity.uuid), [all, entity.uuid]);

  const set = (change: Partial<EntityDefinition>) => { setDraft((d) => ({ ...d, ...change })); setError(null); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const applied = draft.stereotypes.flatMap((id) => stereotypes.find((s) => s.id === id) ?? []);
  const misfits = applied.filter((s) => !stereotypeFitsKind(s, draft.kind));
  const hidden = applied.filter((s) => s.showInDiagrams === false);
  const nameOf = (ref: string) => resolve(ref)?.name ?? ref;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await ownSave(() => onSave(applyDefinition(entity, draft, resolve)));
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <RefList
          label="Stereotypes"
          addLabel="Add a stereotype"
          refs={draft.stereotypes}
          options={stereotypes.filter((s) => stereotypeFitsKind(s, draft.kind))}
          nameOf={(id) => stereotypes.find((s) => s.id === id)?.name ?? id}
          titleOf={(id) => stereotypes.find((s) => s.id === id)?.description}
          none="No stereotype fits this kind yet."
          onChange={(ids) => set({ stereotypes: ids })}
        />
        {misfits.length > 0 && (
          <p role="alert" style={{ ...hint, color: 'var(--danger)', margin: 0 }}>
            {misfits.map((s) => s.name).join(', ')} {misfits.length > 1 ? 'are' : 'is'} not meant for this kind. Remove {misfits.length > 1 ? 'them' : 'it'} or choose another kind.
          </p>
        )}
        {hidden.length > 0 && <p style={{ ...hint, margin: 0 }}>Diagrams don't show {hidden.map((s) => s.name).join(', ')}.</p>}
      </div>

      <RefList
        label="Extends"
        addLabel="Add a supertype"
        refs={refsOfKind(draft.extends, draft.kind, resolve)}
        options={parentOptions.map(asOption)}
        nameOf={nameOf}
        onChange={(refs) => set({ extends: refs })}
      />
      {draft.kind === 'class' && (
        <RefList
          label="Implements"
          addLabel="Add an interface"
          refs={refsOfKind(draft.implements, 'interface', resolve)}
          options={interfaceOptions.map(asOption)}
          nameOf={nameOf}
          onChange={(refs) => set({ implements: refs })}
        />
      )}
      {draft.kind === 'enumeration' && (
        <Literals value={draft.literals} onChange={(literals) => set({ literals })} />
      )}

      <Group label="Metadata">
        <MetadataEditor entries={draft.metadata} stereotypes={applied} onChange={(metadata) => set({ metadata })} />
      </Group>

      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--fs-sm)', margin: 0 }}>Not saved. {error}</p>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Button variant="primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</Button>
        <Button variant="ghost" disabled={!dirty || saving} onClick={() => { setDraft(saved); setError(null); }}>Discard</Button>
        {dirty && !saving && <span style={hint}>Unsaved changes</span>}
      </div>
    </div>
  );
}
