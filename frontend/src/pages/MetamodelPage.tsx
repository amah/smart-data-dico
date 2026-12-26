/**
 * The metamodel: the UML core, and the profiles that extend it with
 * stereotypes. Project profiles are edited here as YAML (or JSON) text.
 */
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, Chip, EmptyState, Toolbar } from '../components/ui';
import { useCommand } from '../kernel/useCommand';
import { metamodelApi, type Metamodel, type MetamodelProfile } from '../services/api';

const CORE = 'uml';
const DRAFT = '(new)';

const template = (name: string) => `name: ${name}
label: My profile
description: What this profile is for.
extends: uml            # or ddd, or another profile
stereotypes:
  - name: my-stereotype
    label: My Stereotype
    description: When to use it.
    appliesTo: Class    # a UML metaclass: Class, Property, Association, Package, Model
    # specializes: aggregate-root   # to inherit from another stereotype
    # showInDiagrams: false         # when it only records data, such as a security level
    properties:
      - { name: owner, type: string, required: true }
    notation:           # how it looks in diagrams
      badge: MY
      border: primary
`;

const box: CSSProperties = { border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--bg-raised)' };
const small: CSSProperties = { fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' };
const cell: CSSProperties = { padding: '6px 10px', textAlign: 'left', verticalAlign: 'top', borderTop: '1px solid var(--border)' };

const errorsOf = (e: unknown): string[] => {
  const data = (e as { response?: { data?: { errors?: string[]; message?: string } } })?.response?.data;
  return data?.errors?.length ? data.errors : [data?.message ?? 'The server could not be reached. Try again.'];
};

export default function MetamodelPage() {
  const run = useCommand();
  const [metamodel, setMetamodel] = useState<Metamodel | null>(null);
  const [selected, setSelected] = useState<string>(CORE);
  const [draft, setDraft] = useState<string | null>(null); // edited text, null when untouched
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setMetamodel(await metamodelApi.get());
    } catch (e) {
      setErrors(errorsOf(e));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const select = (name: string) => {
    if (draft !== null && !confirm('Discard your unsaved changes?')) return;
    setSelected(name);
    setErrors([]);
    setDraft(name === DRAFT ? template('my-profile') : null);
  };

  /** Save something, then refresh what depends on it. */
  const change = async (action: () => Promise<unknown>, then: string) => {
    setSaving(true);
    setErrors([]);
    try {
      await action();
      setDraft(null);
      setSelected(then);
      await load();
      // The Stereotypes page keeps its list; a failure there shows its own message.
      await run('data-dictionary.stereotype.loadAll').catch(() => {});
    } catch (e) {
      setErrors(errorsOf(e));
    } finally {
      setSaving(false);
    }
  };

  if (!metamodel) {
    return errors.length > 0
      ? <Problems items={errors} />
      : <EmptyState kind="loading" message="Loading the metamodel…" />;
  }

  const profile = metamodel.profiles.find((p) => p.name === selected);
  const text = draft ?? profile?.content ?? '';
  const save = () => {
    const name = selected === DRAFT ? /^\s*"?name"?\s*:\s*"?([^\s",#]+)/m.exec(text)?.[1] ?? '' : selected;
    if (!name) { setErrors(['The profile needs a `name`']); return; }
    if (selected === DRAFT && metamodel.profiles.some((p) => p.name === name)) {
      setErrors([`There is already a profile named '${name}'`]);
      return;
    }
    void change(() => metamodelApi.saveProfile(name, text), name);
  };
  const toggleApplied = (p: MetamodelProfile) => {
    const next = metamodel.applied.includes(p.name) ? metamodel.applied.filter((n) => n !== p.name) : [...metamodel.applied, p.name];
    void change(() => metamodelApi.apply(next), p.name);
  };

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <Toolbar className="shrink-0">
        <div>
          <h1 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600, color: 'var(--text)' }}>Metamodel</h1>
          <p style={{ ...small, margin: '2px 0 0' }}>
            Models are based on UML. Profiles extend it with <Link to="/stereotypes" className="underline">stereotypes</Link>.
          </p>
        </div>
        <Toolbar.Spacer />
        <Button variant="primary" icon="plus" style={{ whiteSpace: 'nowrap' }} onClick={() => select(DRAFT)}>New profile</Button>
      </Toolbar>

      <div className="flex flex-col md:flex-row" style={{ gap: 12 }}>
        <nav aria-label="Metamodel" className="md:w-56 md:self-start shrink-0" style={{ ...box, padding: 6 }}>
          <Item active={selected === CORE} onClick={() => select(CORE)} title="UML" note={`Core, version ${metamodel.uml.version}`} />
          {metamodel.profiles.map((p) => (
            <Item
              key={p.name}
              active={selected === p.name}
              onClick={() => select(p.name)}
              title={p.label}
              note={`${p.builtIn ? 'Built-in' : 'Project'} profile, ${p.active ? 'active' : metamodel.problems.some((x) => x.profile === p.name && x.severity === 'error') ? 'has errors' : 'not applied'}`}
            />
          ))}
          {selected === DRAFT && <Item active onClick={() => {}} title="New profile" note="Not saved" />}
        </nav>

        <div className="flex flex-col min-w-0" style={{ flex: 1, gap: 12 }}>
          <Problems items={[
            ...errors,
            ...metamodel.problems.filter((p) => p.profile === selected || !metamodel.profiles.some((x) => x.name === p.profile)).map((p) => p.message),
          ]} />

          {selected === CORE && (
            <Table label="UML metaclasses" head={['Metaclass', 'Specializes', 'In the dictionary', 'Meaning']}>
              {metamodel.uml.metaclasses.map((m) => (
                <tr key={m.name}>
                  <th scope="row" style={{ ...cell, fontWeight: 600, fontStyle: m.isAbstract ? 'italic' : undefined }}>
                    {m.name}{m.stereotypeTarget && <> <Chip tone="accent">can be stereotyped</Chip></>}
                  </th>
                  <td style={cell}>{m.specializes}</td>
                  <td style={cell}>{m.storedAs ?? <span style={small}>{m.isAbstract ? 'abstract' : 'not yet'}</span>}</td>
                  <td style={cell}>{m.description}</td>
                </tr>
              ))}
            </Table>
          )}

          {profile && (
            <>
              <div style={{ ...box, padding: 12, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <h2 style={{ margin: 0, fontSize: 'var(--fs-md)', fontWeight: 600 }}>{profile.label}</h2>
                  <p style={{ ...small, margin: '2px 0 0' }}>
                    {profile.description} Extends {profile.extends.join(', ')}.
                    {profile.file && <> Stored in <code>{profile.file}</code>.</>}
                  </p>
                </div>
                {profile.builtIn ? (
                  profile.active && !metamodel.applied.includes(profile.name)
                    ? <span style={small}>Active because another profile extends it</span>
                    : <Button variant={profile.active ? 'secondary' : 'primary'} disabled={saving} onClick={() => toggleApplied(profile)}>
                        {profile.active ? 'Stop applying' : 'Apply to this project'}
                      </Button>
                ) : (
                  <Button variant="danger" disabled={saving} onClick={() => {
                    if (confirm(`Delete profile "${profile.name}"? Elements keep the stereotypes they have.`)) void change(() => metamodelApi.deleteProfile(profile.name), CORE);
                  }}>Delete</Button>
                )}
              </div>
              {profile.stereotypes.length > 0 && <Stereotypes profile={profile} />}
            </>
          )}

          {(profile || selected === DRAFT) && (
            <div style={{ ...box, padding: 12 }}>
              <label htmlFor="profile-source" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                {profile?.builtIn ? 'Definition (read-only)' : 'Definition, in YAML or JSON'}
              </label>
              <textarea
                id="profile-source"
                value={text}
                readOnly={profile?.builtIn}
                onChange={(e) => setDraft(e.target.value)}
                spellCheck={false}
                rows={Math.min(28, Math.max(14, text.split('\n').length + 1))}
                style={{
                  display: 'block', width: '100%', marginTop: 6, padding: 10, resize: 'vertical', whiteSpace: 'pre', overflow: 'auto',
                  fontFamily: 'var(--font-mono, monospace)', fontSize: 'var(--fs-sm)', color: 'var(--text)',
                  background: 'var(--bg-subtle)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)',
                }}
              />
              {!profile?.builtIn && (
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <Button variant="primary" disabled={saving || draft === null} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
                  {draft !== null && <Button variant="ghost" disabled={saving} onClick={() => { setDraft(null); setErrors([]); if (selected === DRAFT) setSelected(CORE); }}>Cancel</Button>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const Stereotypes = ({ profile }: { profile: MetamodelProfile }) => (
  <Table label={`Stereotypes of ${profile.label}`} head={['Stereotype', 'Extends', 'Properties', 'In diagrams']}>
    {profile.stereotypes.map((s) => (
      <tr key={s.name}>
        <th scope="row" style={{ ...cell, fontWeight: 600 }}>
          «{s.label ?? s.name}»
          {s.isAbstract && <> <Chip>abstract</Chip></>}
          {s.description && <div style={{ ...small, fontWeight: 400 }}>{s.description}</div>}
        </th>
        <td style={cell}>{s.appliesTo}{s.specializes && <div style={small}>through {s.specializes}</div>}</td>
        <td style={cell}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {s.properties.map((p) => <Chip key={p.name} tone={p.required ? 'accent' : 'neutral'} title={p.description}>{p.name}: {p.type}{p.required ? ' (required)' : ''}</Chip>)}
          </div>
        </td>
        <td style={cell}>{s.showInDiagrams === false ? 'not shown' : s.notation?.badge ? `«${s.notation.badge}»` : s.notation ? 'styled' : ''}</td>
      </tr>
    ))}
  </Table>
);

const Table = ({ label, head, children }: { label: string; head: string[]; children: ReactNode }) => (
  <div style={{ ...box, overflowX: 'auto' }}>
    <table aria-label={label} style={{ width: '100%', minWidth: 560, borderCollapse: 'collapse', fontSize: 'var(--fs-sm)' }}>
      <thead><tr>{head.map((h) => <th key={h} scope="col" style={{ ...cell, borderTop: 0, color: 'var(--text-muted)', fontWeight: 600 }}>{h}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

const Item = ({ active, onClick, title, note }: { active: boolean; onClick: () => void; title: string; note: string }) => (
  <button
    type="button"
    onClick={onClick}
    aria-current={active ? 'true' : undefined}
    style={{
      display: 'block', width: '100%', textAlign: 'left', padding: '7px 10px', border: 0, borderRadius: 'var(--radius-sm)', cursor: 'pointer',
      background: active ? 'var(--accent-soft)' : 'transparent', color: 'var(--text)', fontSize: 'var(--fs-md)', fontWeight: active ? 600 : 400,
    }}
  >
    {title}
    <span style={{ ...small, display: 'block', fontWeight: 400 }}>{note}</span>
  </button>
);

const Problems = ({ items }: { items: string[] }) => (items.length === 0 ? null : (
  <ul role="alert" style={{ margin: 0, padding: '10px 12px 10px 28px', listStyle: 'disc', fontSize: 'var(--fs-sm)', color: 'var(--text)', background: 'var(--danger-soft)', border: '1px solid var(--danger)', borderRadius: 'var(--radius-md)' }}>
    {[...new Set(items)].map((m) => <li key={m}>{m}</li>)}
  </ul>
));
