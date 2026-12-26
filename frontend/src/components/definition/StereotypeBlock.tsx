/** One stereotype of a class, with a field for each of its properties. */
import { useState, type ReactNode } from 'react';
import type { StereotypeDefinition, TagDefinition } from '../../types/uml';
import { isList, isNeeded, isNumber, isYesNo, titleOf, type Tags } from '../../utils/classifierForm';
import { Button } from '../ui';
import { Field, fieldStyle } from '../ui/Field';
import { hint, Remove } from './parts';

interface BlockProps {
  title: string;
  profile?: string;
  about?: string;
  note?: ReactNode;
  onRemove: () => void;
  children?: ReactNode;
}

function Block({ title, profile, about, note, onRemove, children }: BlockProps) {
  return (
    <section aria-label={title} style={{ borderTop: '1px solid var(--border)', padding: '8px 0 12px' }}>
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

const FIELDS = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: '10px 16px', alignItems: 'end' } as const;
const wide = { ...fieldStyle, width: '100%', minWidth: 0 } as const;

export function StereotypeBlock({ stereotypeKey, definition, tags, fits, onChange, onRemove }: {
  stereotypeKey: string;
  /** Absent when no profile defines it any more. */
  definition?: StereotypeDefinition;
  tags: Tags;
  /** Whether it is meant for the kind of the class. */
  fits: boolean;
  onChange: (tags: Tags) => void;
  onRemove: () => void;
}) {
  if (!definition) {
    return (
      <Block title={stereotypeKey} onRemove={onRemove}
        note={<p role="alert" style={{ ...hint, color: 'var(--danger)', margin: 0 }}>No profile defines this stereotype. Add its definition, or remove it here.</p>} />
    );
  }
  const title = titleOf(definition);
  // A value set in the files under a name the stereotype doesn't have.
  const unknown = Object.keys(tags).filter((name) => !definition.properties.some((p) => p.name === name));
  return (
    <Block title={title} profile={definition.profileLabel} about={definition.description} onRemove={onRemove}
      note={!fits && <p role="alert" style={{ ...hint, color: 'var(--danger)', margin: '8px 0 0' }}>{title} is not meant for this kind. Remove it or choose another kind.</p>}>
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
  if (isNumber(tag)) {
    return <input type="number" step={tag.type === 'Integer' ? 1 : 'any'} style={wide} value={asText(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />;
  }
  return <input type="text" style={wide} value={asText(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />;
}

/** One item a line. */
function ListControl({ tag, value, onChange }: { tag: TagDefinition; value: unknown; onChange: (value: unknown) => void }) {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',').map((x) => x.trim()) : value === undefined || value === null ? [] : [value];
  const joined = items.map(asText).join('\n');
  // The text as typed: an empty last line is where the next item goes.
  const [text, setText] = useState(joined);
  const read = (from: string) => from.split('\n').map((x) => x.trim()).filter(Boolean);
  const shown = read(text).join('\n') === joined ? text : joined;
  if (items.some((x) => typeof x === 'object' && x !== null)) return <span className="mono" style={{ fontSize: 'var(--fs-xs)', overflowWrap: 'anywhere' }}>{asText(value)}</span>;
  return (
    <textarea rows={Math.min(6, Math.max(2, items.length + 1))} placeholder="One a line" style={{ ...wide, height: undefined, padding: '4px 8px', resize: 'vertical' }} value={shown}
      onChange={(e) => {
        setText(e.target.value);
        const next = read(e.target.value);
        onChange(next.length === 0 ? undefined : isNumber(tag) ? next.map(Number) : next);
      }} />
  );
}

/** Values under names of the user's own. */
export function FreeValues({ tags, onChange }: { tags: Tags; onChange: (tags: Tags) => void }) {
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const names = Object.keys(tags).filter((n) => tags[n] !== undefined);
  const taken = names.includes(name.trim());
  const add = () => {
    onChange({ ...tags, [name.trim()]: value });
    setName('');
    setValue('');
  };
  const typeOf = (v: unknown) => (typeof v === 'boolean' ? 'Boolean' : typeof v === 'number' ? 'Real' : 'String');
  return (
    <section aria-label="Other values" style={{ borderTop: '1px solid var(--border)', padding: '8px 0 12px' }}>
      <h3 style={{ margin: 0, fontSize: 'var(--fs-md)', fontWeight: 600, lineHeight: '28px' }}>Other values</h3>
      <p style={{ ...hint, margin: '0 0 8px', maxWidth: '65ch' }}>Values no stereotype defines. Use a stereotype for what several classes have in common.</p>
      <div style={FIELDS}>
        {names.map((n) => (
          <div key={n} style={{ display: 'flex', alignItems: 'end', gap: 4 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Field label={n}><Control tag={{ name: n, label: n, type: typeOf(tags[n]), multiplicity: Array.isArray(tags[n]) ? '0..*' : '0..1' }} value={tags[n]} onChange={(v) => onChange({ ...tags, [n]: v ?? '' })} /></Field>
            </div>
            <Remove label={`Remove ${n}`} onClick={() => onChange({ ...tags, [n]: undefined })} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: names.length > 0 ? 10 : 0 }}>
        <input aria-label="Name of a new value" placeholder="Name" style={{ ...fieldStyle, flex: '1 1 140px', minWidth: 0 }} value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="New value" placeholder="Value" style={{ ...fieldStyle, flex: '1 1 140px', minWidth: 0 }} value={value} onChange={(e) => setValue(e.target.value)} />
        <Button size="sm" variant="secondary" disabled={!name.trim() || !value.trim() || taken} onClick={add}>Add value</Button>
      </div>
      {taken && <p role="alert" style={{ ...hint, color: 'var(--danger)', margin: '4px 0 0' }}>There is already a value called {name.trim()}.</p>}
    </section>
  );
}
