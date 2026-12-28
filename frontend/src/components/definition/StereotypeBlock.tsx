/** One stereotype of an element, with a field for each of its properties. */
import { useId, useState, type ReactNode } from 'react';
import type { StereotypeDefinition, TagDefinition } from '../../types/uml';
import { isList, isNeeded, isNumber, isYesNo, titleOf, type Tags } from '../../utils/classifierForm';
import { Button } from '../ui';
import { Field, fieldStyle } from '../ui/Field';
import { hint, Remove, useFocusNext } from './parts';

/** Where a link to the stereotypes of an element, or to one of them, leads. */
export const STEREOTYPES_ID = 'stereotypes';
export const blockId = (key: string) => `stereotype-${key.replace('::', '-')}`;

interface BlockProps {
  id?: string;
  title: string;
  profile?: string;
  about?: string;
  note?: ReactNode;
  onRemove: () => void;
  children?: ReactNode;
}

function Block({ id, title, profile, about, note, onRemove, children }: BlockProps) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} aria-label={title} style={{ scrollMarginTop: 12, borderTop: '1px solid var(--border)', padding: '8px 0 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 28 }}>
        <h3 style={{ margin: 0, fontSize: 'var(--fs-md)', fontWeight: 600 }}>{title}</h3>
        {profile && <span style={hint}>{profile}</span>}
        <span style={{ marginLeft: 'auto' }}><Remove label={`Remove ${title}`} onClick={onRemove} /></span>
      </div>
      {about && <p style={{ ...hint, margin: '0 0 8px', maxWidth: '65ch' }}>{about}</p>}
      {children}
      {note}
    </section>
  );
}

const FIELDS = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: '10px 16px', alignItems: 'start' } as const;
const wide = { ...fieldStyle, width: '100%', minWidth: 0 } as const;

export function StereotypeBlock({ stereotypeKey, definition, tags, fits, otherKinds, onChange, onRemove }: {
  stereotypeKey: string;
  /** Absent when no profile defines it any more. */
  definition?: StereotypeDefinition;
  tags: Tags;
  /** Whether it is meant for this kind of element. */
  fits: boolean;
  /** Whether the element can become another kind. */
  otherKinds: boolean;
  onChange: (tags: Tags) => void;
  onRemove: () => void;
}) {
  if (!definition) {
    return (
      <Block id={blockId(stereotypeKey)} title={stereotypeKey} onRemove={onRemove}
        note={<p role="alert" style={{ ...hint, color: 'var(--danger)', margin: 0 }}>No profile defines this stereotype. Add its definition, or remove it here.</p>} />
    );
  }
  const title = titleOf(definition);
  // A value set in the files under a name the stereotype doesn't have.
  const unknown = Object.keys(tags).filter((name) => !definition.properties.some((p) => p.name === name));
  return (
    <Block id={blockId(stereotypeKey)} title={title} profile={definition.profileLabel} about={definition.description} onRemove={onRemove}
      note={!fits && <p role="alert" style={{ ...hint, color: 'var(--danger)', margin: '8px 0 0' }}>{title} is not meant for this kind of element. Remove it{otherKinds && ', or choose another kind'}.</p>}>
      {definition.properties.length > 0 && (
        <div style={FIELDS}>
          {definition.properties.map((p) => <TagField key={p.name} tag={p} value={tags[p.name]} onChange={(v) => onChange({ ...tags, [p.name]: v })} />)}
        </div>
      )}
      {unknown.map((name) => (
        <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-sm)' }}>
          <span className="mono" style={{ overflowWrap: 'anywhere' }}>{name}: {asText(tags[name])}</span>
          <span style={hint}>not defined by {title}</span>
          <Remove label={`Remove ${name}`} onClick={() => onChange({ ...tags, [name]: undefined })} />
        </div>
      ))}
    </Block>
  );
}

const asText = (v: unknown): string => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

function TagField({ tag, value, onChange }: { tag: TagDefinition; value: unknown; onChange: (value: unknown) => void }) {
  const label = `${titleOf(tag)}${isNeeded(tag) && (value === undefined || value === '') ? ' (needed)' : ''}`;
  if (isList(tag) && tag.values) return <Choices label={label} title={tag.description} options={tag.values} value={value} onChange={onChange} />;
  return <div title={tag.description}><Field label={label}><Control tag={tag} value={value} onChange={onChange} /></Field></div>;
}

function Control({ tag, value, onChange }: { tag: TagDefinition; value: unknown; onChange: (value: unknown) => void }) {
  if (isList(tag)) return <ListControl tag={tag} value={value} onChange={onChange} />;
  if (tag.values || isYesNo(tag)) {
    const options = tag.values ?? ['true', 'false'];
    const current = asText(value);
    return (
      <select style={wide} value={current} onChange={(e) => onChange(e.target.value === '' ? undefined : tag.values ? e.target.value : e.target.value === 'true')}>
        <option value="">Not set</option>
        {current && !options.includes(current) && <option value={current}>{current} (not allowed)</option>}
        {options.map((o) => <option key={o} value={o}>{tag.values ? o : o === 'true' ? 'Yes' : 'No'}</option>)}
      </select>
    );
  }
  if (typeof value === 'object' && value !== null) return <span className="mono" style={{ fontSize: 'var(--fs-xs)', overflowWrap: 'anywhere' }}>{asText(value)}</span>;
  if (isNumber(tag)) return <NumberControl tag={tag} value={value} onChange={onChange} />;
  return <input type="text" style={wide} value={asText(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : fromText(tag, e.target.value, [value]))} />;
}

/** Keeps the text as typed: on the way to 1.05 there is 1.0, which is the number 1. */
function NumberControl({ tag, value, onChange }: { tag: TagDefinition; value: unknown; onChange: (value: unknown) => void }) {
  const [text, setText] = useState(asText(value));
  const isSame = text === '' ? asText(value) === '' : asText(value) !== '' && Number(text) === Number(value);
  return (
    <input type="number" step={tag.type === 'Integer' ? 1 : 'any'} min={tag.minimum} style={wide} value={isSame ? text : asText(value)}
      onChange={(e) => { setText(e.target.value); onChange(e.target.value === '' ? undefined : Number(e.target.value)); }} />
  );
}

/** What a text stands for: a number or yes/no where the property, or the values it had, are that. */
function fromText(tag: TagDefinition, text: string, before: unknown[]): unknown {
  if (tag.type !== 'Any' && !isNumber(tag)) return text;
  const same = before.find((x) => x !== undefined && asText(x) === text);
  if (same !== undefined) return same;
  const all = (type: string) => before.length > 0 && before.every((x) => typeof x === type);
  if ((isNumber(tag) || all('number')) && Number.isFinite(Number(text))) return Number(text);
  if (all('boolean') && (text === 'true' || text === 'false')) return text === 'true';
  return text;
}

/** Several values may also be written as text with commas. */
const itemsOf = (value: unknown): unknown[] =>
  (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',').map((x) => x.trim()).filter(Boolean) : value === undefined || value === null ? [] : [value]);

/** Several of a few values. */
function Choices({ label, title, options, value, onChange }: { label: string; title?: string; options: string[]; value: unknown; onChange: (value: unknown) => void }) {
  const chosen = itemsOf(value).map(asText);
  const all = [...options, ...chosen.filter((x) => !options.includes(x))];
  const toggle = (option: string) => {
    const next = all.filter((x) => (x === option) !== chosen.includes(x));
    onChange(next.length > 0 ? next : undefined);
  };
  return (
    <fieldset title={title} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <legend style={{ ...hint, color: 'var(--text-muted)', padding: 0, marginBottom: 4 }}>{label}</legend>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
        {all.map((o) => (
          <label key={o} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 24, fontSize: 'var(--fs-sm)' }}>
            <input type="checkbox" checked={chosen.includes(o)} onChange={() => toggle(o)} />
            {o}{!options.includes(o) && ' (not allowed)'}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One item a line. */
function ListControl({ tag, value, onChange }: { tag: TagDefinition; value: unknown; onChange: (value: unknown) => void }) {
  const items = itemsOf(value);
  const joined = items.map(asText).join('\n');
  // The text as typed: an empty last line is where the next item goes.
  const [text, setText] = useState(joined);
  const read = (from: string) => from.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => fromText(tag, x, items));
  const shown = read(text).map(asText).join('\n') === joined ? text : joined;
  if (items.some((x) => typeof x === 'object' && x !== null)) return <span className="mono" style={{ fontSize: 'var(--fs-xs)', overflowWrap: 'anywhere' }}>{asText(value)}</span>;
  return (
    <textarea rows={Math.min(6, Math.max(2, items.length + 1))} placeholder="One a line" style={{ ...wide, height: undefined, padding: '4px 8px', resize: 'vertical' }} value={shown}
      onChange={(e) => {
        setText(e.target.value);
        const next = read(e.target.value);
        onChange(next.length === 0 ? undefined : next);
      }} />
  );
}

/** Values under names of the user's own. */
export function FreeValues({ tags, onChange }: { tags: Tags; onChange: (tags: Tags) => void }) {
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const nameId = useId();
  const focusNext = useFocusNext();
  const names = Object.keys(tags).filter((n) => tags[n] !== undefined);
  const taken = names.includes(name.trim());
  const add = () => {
    onChange({ ...tags, [name.trim()]: value });
    setName('');
    setValue('');
    focusNext(nameId);
  };
  const typeOf = (v: unknown) => (typeof v === 'boolean' ? 'Boolean' : typeof v === 'number' ? 'Real' : 'String');
  return (
    <section aria-label="Other values" style={{ borderTop: '1px solid var(--border)', padding: '8px 0 12px' }}>
      <h3 style={{ margin: 0, fontSize: 'var(--fs-md)', fontWeight: 600, lineHeight: '28px' }}>Other values</h3>
      <p style={{ ...hint, margin: '0 0 8px', maxWidth: '65ch' }}>Values no stereotype defines. Use a stereotype for what several elements have in common.</p>
      <div style={FIELDS}>
        {names.map((n) => (
          <div key={n} style={{ display: 'flex', alignItems: 'end', gap: 4 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Field label={n}><Control tag={{ name: n, label: n, type: Array.isArray(tags[n]) ? 'Any' : typeOf(tags[n]), multiplicity: Array.isArray(tags[n]) ? '0..*' : '0..1' }} value={tags[n]} onChange={(v) => onChange({ ...tags, [n]: v ?? '' })} /></Field>
            </div>
            <Remove label={`Remove ${n}`} onClick={() => { focusNext(nameId); onChange({ ...tags, [n]: undefined }); }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: names.length > 0 ? 10 : 0 }}>
        <input id={nameId} aria-label="Name of a new value" placeholder="Name" style={{ ...fieldStyle, flex: '1 1 140px', minWidth: 0 }} value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="New value" placeholder="Value" style={{ ...fieldStyle, flex: '1 1 140px', minWidth: 0 }} value={value} onChange={(e) => setValue(e.target.value)} />
        <Button size="sm" variant="secondary" disabled={!name.trim() || !value.trim() || taken} onClick={add}>Add value</Button>
      </div>
      {taken && <p role="alert" style={{ ...hint, color: 'var(--danger)', margin: '4px 0 0' }}>There is already a value called {name.trim()}.</p>}
    </section>
  );
}
