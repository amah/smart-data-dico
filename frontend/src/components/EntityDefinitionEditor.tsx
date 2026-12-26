/**
 * What an entity is, in UML terms: its kind, stereotypes, supertypes, interfaces
 * and literals, with its metadata. Nothing is written until Save.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { Entity, Stereotype } from '../types';
import { apiErrorDetail } from '../utils/apiErrorDetail';
import {
  applyDefinition, canBeAbstract, definitionOf, entityResolver, possibleParents, refsOfKind, type EntityDefinition,
} from '../utils/entityDefinition';
import { KIND_LABELS, stereotypeFitsKind, type EntityKind } from '../utils/uml';
import MetadataEditor from './MetadataEditor';
import { Button, Icon } from './ui';
import { Field, fieldStyle } from './ui/Field';

interface Props {
  entity: Entity;
  /** Every entity of the project, to choose supertypes and interfaces from. */
  all: Entity[];
  stereotypes: Stereotype[];
  onSave: (next: Entity) => Promise<void>;
}

function withLater(draft: EntityDefinition, before: EntityDefinition, now: EntityDefinition): EntityDefinition {
  const isUntouched = (key: string) => JSON.stringify(draft[key as keyof EntityDefinition]) === JSON.stringify(before[key as keyof EntityDefinition]);
  return Object.fromEntries(Object.keys(now).map((key) => [key, (isUntouched(key) ? now : draft)[key as keyof EntityDefinition]])) as unknown as EntityDefinition;
}

const hint = { fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)' } as const;

export default function EntityDefinitionEditor({ entity, all, stereotypes, onSave }: Props) {
  const saved = useMemo(() => definitionOf(entity), [entity]);
  const [draft, setDraft] = useState<EntityDefinition>(saved);
  const [saving, setSaving] = useState(false);
  // When the entity changes elsewhere, what isn't saved here stays and the rest follows.
  const [basis, setBasis] = useState(saved);
  const isOwnSave = useRef(false);
  if (basis !== saved) {
    setBasis(saved);
    setDraft(isOwnSave.current ? saved : withLater(draft, basis, saved));
    isOwnSave.current = false;
  }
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
    isOwnSave.current = true;
    try {
      await onSave(applyDefinition(entity, draft, resolve));
    } catch (err) {
      isOwnSave.current = false;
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

const Group = ({ label, children }: { label: string; children: ReactNode }) => (
  <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <legend style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginBottom: 6, padding: 0 }}>{label}</legend>
    {children}
  </fieldset>
);

interface Option { id: string; name: string }
const asOption = (e: Entity): Option => ({ id: e.uuid, name: e.name });

function RefList({ label, addLabel, refs, options, nameOf, titleOf, none = 'No entity of a suitable kind yet.', onChange }: {
  label: string;
  addLabel: string;
  refs: string[];
  options: Option[];
  nameOf: (ref: string) => string;
  titleOf?: (ref: string) => string | undefined;
  /** Shown when there is nothing to choose. */
  none?: string;
  onChange: (refs: string[]) => void;
}) {
  const free = options.filter((e) => !refs.some((ref) => ref === e.id || ref === e.name)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Group label={label}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {refs.map((ref) => (
          <span key={ref} title={titleOf?.(ref)} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, height: 28, paddingLeft: 8, fontSize: 'var(--fs-sm)', background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
            <span className="mono">{nameOf(ref)}</span>
            <Remove label={`Remove ${nameOf(ref)}`} onClick={() => onChange(refs.filter((r) => r !== ref))} />
          </span>
        ))}
        {free.length > 0 ? (
          <select aria-label={addLabel} style={{ ...fieldStyle, maxWidth: 240 }} value="" onChange={(e) => onChange([...refs, e.target.value])}>
            <option value="">{addLabel}…</option>
            {free.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        ) : refs.length === 0 && <span style={hint}>{none}</span>}
      </div>
    </Group>
  );
}

function Literals({ value, onChange }: { value: EntityDefinition['literals']; onChange: (next: EntityDefinition['literals']) => void }) {
  const update = (i: number, change: Partial<EntityDefinition['literals'][number]>) =>
    onChange(value.map((l, at) => (at === i ? { ...l, ...change } : l)));
  return (
    <Group label="Literals">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {value.map((literal, i) => (
          <div key={i} style={{ display: 'flex', gap: 8 }}>
            <input aria-label={`Literal ${i + 1}`} placeholder="Name" className="mono" style={{ ...fieldStyle, fontFamily: undefined, width: 180, minWidth: 0 }} value={literal.name} onChange={(e) => update(i, { name: e.target.value })} />
            <input aria-label={`Description of literal ${i + 1}`} placeholder="Description" style={{ ...fieldStyle, flex: 1, minWidth: 0 }} value={literal.description ?? ''} onChange={(e) => update(i, { description: e.target.value })} />
            <Remove label={`Remove literal ${literal.name || i + 1}`} onClick={() => onChange(value.filter((_, at) => at !== i))} />
          </div>
        ))}
        <div><Button size="sm" variant="secondary" icon="plus" onClick={() => onChange([...value, { name: '' }])}>Add literal</Button></div>
      </div>
    </Group>
  );
}

const Remove = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} style={{ width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, color: 'var(--text-muted)', cursor: 'pointer' }}>
    <Icon name="close" size={12} />
  </button>
);
