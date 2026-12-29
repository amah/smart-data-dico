/** What is recorded about an element, to read only. */
import type { ReactNode } from 'react';
import { Link } from '../../navigation';
import type { StereotypeList, TypeRef, UmlClassifier, UmlElement } from '../../types/uml';
import { appliedOf, formOf, isYesNo, titleOf } from '../../utils/classifierForm';
import { KIND_LABELS } from '../../utils/uml';
import { hint } from './parts';

/** One stereotype with its values, as text. */
export interface Stored { key: string; title: string; values: Array<{ label: string; text?: string }> }

const text = (value: unknown): string => (Array.isArray(value) ? value.map(text).join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));

export function storedOf(element: UmlElement, { stereotypes }: StereotypeList, profile = ''): Stored[] {
  return Object.entries(appliedOf(element)).filter(([key]) => key.startsWith(profile)).map(([key, tags]) => {
    const definition = stereotypes.find((s) => s.key === key);
    return {
      key,
      title: definition ? titleOf(definition) : key.split('::')[1],
      values: Object.entries(tags ?? {}).map(([name, value]) => {
        const tag = definition?.properties.find((p) => p.name === name);
        const label = tag ? titleOf(tag) : name;
        if (typeof value === 'boolean' || (tag && isYesNo(tag))) return String(value) === 'true' ? { label } : { label, text: 'No' };
        return { label, text: text(value) };
      }),
    };
  });
}

export const Row = ({ name, children }: { name: ReactNode; children: ReactNode }) => (
  <li style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 16px', padding: '6px 0', borderTop: '1px solid var(--border)', fontSize: 'var(--fs-sm)', lineHeight: 1.6 }}>
    <div style={{ flex: '0 0 200px', overflowWrap: 'anywhere' }}>{name}</div>
    <div style={{ flex: '1 1 260px', minWidth: 0 }}>{children}</div>
  </li>
);

export const Values = ({ values }: { values: Stored['values'] }) => (
  <span style={{ overflowWrap: 'anywhere' }}>
    {values.length === 0 && <span style={{ color: 'var(--text-subtle)' }}>no values</span>}
    {values.map((v, i) => (
      <span key={v.label}>{i > 0 && <span style={{ color: 'var(--text-subtle)' }}> · </span>}{v.text === undefined ? v.label : <>{v.label}: <span className="mono">{v.text}</span></>}</span>
    ))}
  </span>
);

/** The stereotypes of an element, for who can't edit them. */
export function StoredStereotypes({ element, list }: { element: UmlElement; list: StereotypeList }) {
  const stored = storedOf(element, list);
  if (stored.length === 0) return <p style={{ ...hint, margin: 0 }}>No stereotypes.</p>;
  return <ul>{stored.map((s) => <Row key={s.key} name={s.title}><Values values={s.values} /></Row>)}</ul>;
}

/** What a class is, for who can't edit it. */
export function ClassifierFacts({ classifier, list }: { classifier: UmlClassifier; list: StereotypeList }) {
  const { kind, isAbstract, literals } = formOf(classifier);
  const links = (refs: TypeRef[] = []) => refs.map((r, i) => (
    <span key={r.id ?? r.name}>{i > 0 && ', '}{r.package ? <Link style={{ color: 'var(--accent)' }} to={`/packages/${r.package}/entities/${r.name}`}>{r.name}</Link> : r.name}</span>
  ));
  return (
    <div style={{ maxWidth: 760 }}>
      <ul>
        <Row name="Kind">{KIND_LABELS[kind]}{isAbstract && ', abstract'}</Row>
        {!!classifier.generalizations?.length && <Row name="Extends">{links(classifier.generalizations)}</Row>}
        {!!classifier.interfaceRealizations?.length && <Row name="Implements">{links(classifier.interfaceRealizations)}</Row>}
        {literals.length > 0 && <Row name="Literals">{literals.map((l) => <div key={l.name}><span className="mono">{l.name}</span>{l.description && `: ${l.description}`}</div>)}</Row>}
      </ul>
      <h2 style={{ margin: '16px 0 6px', fontSize: 'var(--fs-lg)', fontWeight: 600 }}>Stereotypes</h2>
      <StoredStereotypes element={classifier} list={list} />
    </div>
  );
}

/** A form that isn't there yet, or can't be; or, with `stale`, one that shows what was there before a save. */
export function ReadingNote({ what, failed, stale }: { what: string; failed: boolean; stale?: boolean }) {
  if (stale) return <p role="alert" style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--danger)' }}>The page could not be refreshed, so it may show older values. Your last save was kept. Reload the page.</p>;
  return failed
    ? <p role="alert" style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--danger)' }}>{what} could not be read. Check that the server is running, then reload the page.</p>
    : <p style={{ ...hint, margin: 0 }}>Loading…</p>;
}
