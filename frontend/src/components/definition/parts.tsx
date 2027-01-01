/** The parts of the forms that say what a class is. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AskBeforeLeaving } from '../../navigation';
import type { Entity } from '../../types';
import type { EntityDefinition } from '../../utils/entityDefinition';
import { Button, Icon } from '../ui';
import { fieldStyle } from '../ui/Field';

export const hint = { fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)' } as const;

export const Group = ({ label, children }: { label: string; children: ReactNode }) => (
  <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <legend style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginBottom: 6, padding: 0 }}>{label}</legend>
    {children}
  </fieldset>
);

/** Moves the focus to an element once it is on the page, when the one that had it goes. */
export function useFocusNext(): (id: string) => void {
  const next = useRef<string>();
  useEffect(() => {
    if (next.current) document.getElementById(next.current)?.focus();
    next.current = undefined;
  });
  return (id) => { next.current = id; };
}

/** A list to choose from, and a button to add the choice: with the keyboard, going through the list must not add anything. */
export function AddFrom({ id, label, options, onAdd, children }: { id?: string; /** "Add a …" */ label: string; options: string[]; onAdd: (option: string) => void; children: ReactNode }) {
  const [chosen, setChosen] = useState('');
  const isThere = options.includes(chosen);
  return (
    <span style={{ display: 'inline-flex', gap: 4, minWidth: 0 }}>
      <select id={id} aria-label={label} style={{ ...fieldStyle, maxWidth: 240, minWidth: 0 }} value={isThere ? chosen : ''} onChange={(e) => setChosen(e.target.value)}>
        <option value="">{label}…</option>
        {children}
      </select>
      <Button variant="secondary" aria-label={label.replace(/^Add an? /, 'Add the chosen ')} disabled={!isThere} onClick={() => { onAdd(chosen); setChosen(''); }}>Add</Button>
    </span>
  );
}

export interface Option { id: string; name: string }
export const asOption = (e: Entity): Option => ({ id: e.uuid, name: e.name });

export function RefList({ label, addLabel, refs, options, nameOf, titleOf, none = 'No entity of a suitable kind yet.', onChange }: {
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
  const selectId = useId();
  const focusNext = useFocusNext();
  const free = options.filter((e) => !refs.some((ref) => ref === e.id || ref === e.name)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Group label={label}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {refs.map((ref) => (
          <span key={ref} title={titleOf?.(ref)} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, height: 28, paddingLeft: 8, fontSize: 'var(--fs-sm)', background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
            <span className="mono">{nameOf(ref)}</span>
            <Remove label={`Remove ${nameOf(ref)}`} onClick={() => { focusNext(selectId); onChange(refs.filter((r) => r !== ref)); }} />
          </span>
        ))}
        {free.length > 0 ? (
          <AddFrom id={selectId} label={addLabel} options={free.map((e) => e.id)} onAdd={(id) => { focusNext(selectId); onChange([...refs, id]); }}>
            {free.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </AddFrom>
        ) : refs.length === 0 && <span style={hint}>{none}</span>}
      </div>
    </Group>
  );
}

export function Literals({ value, onChange }: { value: EntityDefinition['literals']; onChange: (next: EntityDefinition['literals']) => void }) {
  const id = useId();
  const focusNext = useFocusNext();
  const update = (i: number, change: Partial<EntityDefinition['literals'][number]>) =>
    onChange(value.map((l, at) => (at === i ? { ...l, ...change } : l)));
  return (
    <Group label="Literals">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {value.map((literal, i) => (
          <div key={i} style={{ display: 'flex', gap: 8 }}>
            <input id={`${id}-${i}`} aria-label={`Literal ${i + 1}`} placeholder="Name" className="mono" style={{ ...fieldStyle, fontFamily: undefined, width: 180, minWidth: 0 }} value={literal.name} onChange={(e) => update(i, { name: e.target.value })} />
            <input aria-label={`Description of literal ${i + 1}`} placeholder="Description" style={{ ...fieldStyle, flex: 1, minWidth: 0 }} value={literal.description ?? ''} onChange={(e) => update(i, { description: e.target.value })} />
            <Remove label={`Remove literal ${literal.name || i + 1}`} onClick={() => { focusNext(`${id}-add`); onChange(value.filter((_, at) => at !== i)); }} />
          </div>
        ))}
        <div><Button id={`${id}-add`} size="sm" variant="secondary" icon="plus" onClick={() => { focusNext(`${id}-${value.length}`); onChange([...value, { name: '' }]); }}>Add literal</Button></div>
      </div>
    </Group>
  );
}

export const Remove = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} style={{ width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, color: 'var(--text-muted)', cursor: 'pointer' }}>
    <Icon name="close" size={12} />
  </button>
);

/** Save and Discard, for a form that writes nothing before Save. Asks before the person leaves the page with unsaved changes. */
export function SaveBar({ dirty, saving, error, onSave, onDiscard }: { dirty: boolean; saving: boolean; error: string | null; onSave: () => void; onDiscard: () => void }) {
  return (
    <>
      <AskBeforeLeaving when={dirty && !saving} />
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--fs-sm)', margin: 0 }}>Not saved. {error}</p>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Button variant="primary" disabled={!dirty || saving} onClick={onSave}>{saving ? 'Saving…' : 'Save'}</Button>
        <Button variant="ghost" disabled={!dirty || saving} onClick={onDiscard}>Discard</Button>
        {dirty && !saving && <span style={hint}>Unsaved changes</span>}
      </div>
    </>
  );
}
