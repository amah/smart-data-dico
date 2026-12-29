/** Adds or changes an actor, use case, component, artifact or node. */
import { useId, useState } from 'react';
import { usePackageOverview } from '../../hooks/usePackageOverview';
import { model as modelAccess } from '../../model/access';
import type { NamedElement, SystemElement, SystemElementInput, SystemListKey, SystemMetaclass, SystemModel } from '../../types/system';
import { errorText } from '../../utils/errorText';
import { choicesFor, isNode, KIND_LABEL, linkedTo, linksOf, LISTS, NODES } from '../../utils/system';
import { VERSIONS_CHANGED } from '../../utils/versionLinks';
import { Button, Icon, Modal } from '../ui';
import { Field, fieldStyle } from '../ui/Field';

interface SystemFormProps {
  model: SystemModel;
  metaclass: SystemMetaclass;
  /** The one to change. A new one when absent. */
  element?: SystemElement;
  packageName?: string;
  onClose: () => void;
  onSaved: (id: string) => Promise<void>;
}

type Extends = NonNullable<SystemElementInput['extends']>;
const input = { ...fieldStyle, width: '100%' };
const control = 'max-sm:min-h-11';

export default function SystemForm({ model, metaclass, element: given, packageName, onClose, onSaved }: SystemFormProps) {
  // As it was when the form opened.
  const [element] = useState(given);
  const { overview } = usePackageOverview();
  const packages = overview?.packages.map((p) => p.path) ?? [];
  const [kind, setKind] = useState(metaclass);
  const [name, setName] = useState(element?.name ?? '');
  const [description, setDescription] = useState(element?.description ?? '');
  const [home, setHome] = useState(element?.package ?? packageName ?? '');
  const [isAbstract, setAbstract] = useState(!!element?.isAbstract);
  const [points, setPoints] = useState(element?.extensionPoints?.join(', ') ?? '');
  const ids = (key: SystemListKey) => element?.[key]?.flatMap((r) => r.id ?? []) ?? [];
  const [lists, setLists] = useState<Partial<Record<SystemListKey, string[]>>>(() => Object.fromEntries(LISTS[metaclass].map(({ key }) => [key, ids(key)])));
  const [extended, setExtended] = useState<Extends>(() => element?.extends?.map((x) => ({ ...x, extendedCase: x.extendedCase.id ?? '' })) ?? []);
  const [linked, setLinked] = useState(() => (element ? linkedTo(model, element.id) : []));
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);

  const at = home || packages[0] || '';
  const links = linksOf(kind);
  const others = (list: NamedElement[]) => list.filter((e) => e.id !== element?.id);
  const cases = others(choicesFor(model, 'UseCase')) as SystemElement[];
  const word = KIND_LABEL[kind].toLowerCase();

  const save = async () => {
    if (!name.trim()) { setError('Give it a name.'); return; }
    setBusy(true);
    setError(undefined);
    try {
      const id = await modelAccess().save('system.save', [{
        id: element?.id, metaclass: kind, package: at, name, description, ...lists,
        ...((kind === 'Actor' || kind === 'UseCase') && { isAbstract }),
        ...(kind === 'UseCase' && { extensionPoints: points.split(',').map((p) => p.trim()).filter(Boolean), extends: extended.filter((x) => x.extendedCase) }),
        ...(links && { linked }),
      }], element);
      window.dispatchEvent(new Event(VERSIONS_CHANGED));
      await onSaved(id);
    } catch (e) {
      setError(errorText(e, 'It could not be saved. Check that the server is running and try again.'));
      setBusy(false);
    }
  };
  const change = (i: number, next: Partial<Extends[number]>) => setExtended(extended.map((x, k) => (k === i ? { ...x, ...next } : x)));

  return (
    <Modal open title={element ? `Edit ${element.name}` : `Add ${word === 'actor' || word === 'artifact' ? 'an' : 'a'} ${word}`} onClose={onClose} width={560}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!isBusy) void save(); }}>
        <Field label="Name"><input autoFocus className={control} style={input} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        {(!element || isNode(kind)) && <div className="flex gap-3 max-sm:flex-col">
          {!element && (
            <Field label="Package" grow>
              <select className={control} style={input} value={at} onChange={(e) => setHome(e.target.value)}>{[...new Set([...(at ? [at] : []), ...packages])].map((p) => <option key={p}>{p}</option>)}</select>
            </Field>
          )}
          {isNode(kind) && (
            <Field label="Kind" grow>
              <select className={control} style={input} value={kind} onChange={(e) => setKind(e.target.value as SystemMetaclass)}>{NODES.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
            </Field>
          )}
        </div>}
        <Field label="Description"><textarea rows={2} style={{ ...input, height: 'auto' }} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        {links && <Picker label={links.label} choices={others(choicesFor(model, links.from))} value={linked} onChange={setLinked} />}
        {LISTS[kind].map(({ key, label, from }) => <Picker key={key} label={label} choices={others(choicesFor(model, from))} value={lists[key] ?? []} hint={from === 'Interface' ? 'To make one, set the kind of an entity to Interface in its Definition tab.' : undefined} onChange={(v) => setLists({ ...lists, [key]: v })} />)}
        {kind === 'UseCase' && (
          <>
            <Field label="Extension points, separated by commas"><input className={control} style={input} value={points} onChange={(e) => setPoints(e.target.value)} /></Field>
            <fieldset className="m-0 p-0 border-0 flex flex-col gap-2">
              <legend style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>Extends</legend>
              {extended.map((x, i) => (
                <div key={i} className="flex gap-2 max-sm:flex-col">
                  <select aria-label="Use case it extends" className={control} style={input} value={x.extendedCase} onChange={(e) => change(i, { extendedCase: e.target.value, extensionPoint: undefined })}>
                    <option value="">Choose a use case</option>
                    {cases.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <select aria-label="At extension point" className={control} style={input} value={x.extensionPoint ?? ''} onChange={(e) => change(i, { extensionPoint: e.target.value || undefined })}>
                    <option value="">Anywhere</option>
                    {(cases.find((c) => c.id === x.extendedCase)?.extensionPoints ?? []).map((p) => <option key={p}>{p}</option>)}
                  </select>
                  <input aria-label="Condition" placeholder="Condition" className={control} style={input} value={x.condition ?? ''} onChange={(e) => change(i, { condition: e.target.value })} />
                  <Button iconOnly icon="close" variant="ghost" className={control} aria-label="Remove this extension" onClick={() => setExtended(extended.filter((_, k) => k !== i))} />
                </div>
              ))}
              {cases.length > 0 && <div><Button size="sm" icon="plus" className={control} onClick={() => setExtended([...extended, { extendedCase: '' }])}>Add an extension</Button></div>}
            </fieldset>
          </>
        )}
        {(kind === 'Actor' || kind === 'UseCase') && (
          <label className="inline-flex items-center gap-2 max-sm:min-h-11" style={{ fontSize: 'var(--fs-sm)' }}>
            <input type="checkbox" checked={isAbstract} onChange={(e) => setAbstract(e.target.checked)} />Abstract: only others that specialize it are used
          </label>
        )}
        {error && <p role="alert" className="m-0" style={{ color: 'var(--danger)', fontSize: 'var(--fs-sm)' }}>{error}</p>}
        <div className="flex justify-end gap-2">
          <Button className={control} onClick={onClose}>Cancel</Button>
          <Button variant="primary" className={control} disabled={isBusy} onClick={() => void save()}>{isBusy ? 'Saving…' : element ? 'Save changes' : `Add ${word}`}</Button>
        </div>
        {/* So that Enter saves: the buttons above don't submit. */}
        <input type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Rows offered at a time. Typing finds the others. */
const MAX_OFFERED = 30;

/** Several elements chosen by name. */
function Picker({ label, choices, value, hint, onChange }: { label: string; /** How to get one when there is none. */ hint?: string; choices: NamedElement[]; value: string[]; onChange: (ids: string[]) => void }) {
  const [text, setText] = useState('');
  const id = useId();
  const byId = new Map(choices.map((c) => [c.id, c]));
  const needle = text.trim().toLowerCase();
  const free = choices.filter((c) => !value.includes(c.id));
  const found = free.filter((c) => !needle || `${c.package}/${c.name}`.toLowerCase().includes(needle));
  const textOf = (c: NamedElement) => (choices.some((x) => x !== c && x.name === c.name) ? `${c.name} (${c.package})` : c.name);
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1">
      <span id={id} style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((v) => {
          const c = byId.get(v);
          return (
            <span key={v} className="inline-flex items-center gap-1 pl-2 max-sm:min-h-11" style={{ background: 'var(--accent-soft)', borderRadius: 'var(--radius-sm)', fontSize: 'var(--fs-sm)' }}>
              {c ? textOf(c) : 'No longer in the model'}
              <button type="button" className="grid place-items-center w-6 h-6 max-sm:w-11 max-sm:h-11" aria-label={`Remove ${c?.name ?? 'it'} from ${label}`} onClick={() => onChange(value.filter((x) => x !== v))}><Icon name="close" size={11} /></button>
            </span>
          );
        })}
        {choices.length === 0 ? <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>There are none in the model yet. {hint}</span> : free.length > 0 && (
          <>
            {free.length > MAX_OFFERED && <input aria-label={`Search for ${label}`} placeholder="Search…" className={control} style={{ ...fieldStyle, width: 130 }} value={text} onChange={(e) => setText(e.target.value)} />}
            <select aria-label={`Add to ${label}`} className={control} style={{ ...fieldStyle, maxWidth: 220 }} value="" onChange={(e) => { onChange([...value, e.target.value]); setText(''); }}>
              <option value="">{found.length === 0 ? 'None found' : 'Add…'}</option>
              {found.slice(0, MAX_OFFERED).map((c) => <option key={c.id} value={c.id}>{textOf(c)}</option>)}
              {found.length > MAX_OFFERED && <option disabled>{found.length - MAX_OFFERED} more: type to search</option>}
            </select>
          </>
        )}
      </div>
    </div>
  );
}
