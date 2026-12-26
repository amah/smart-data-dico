/**
 * What the UML model says about an entity besides what its definition edits:
 * the values recorded under each stereotype, its table constraints, and which
 * other elements refer to it. Read-only.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ClassifierDetail, TypeRef } from '../types/uml';
import { tableConstraints } from '../utils/umlElement';
import { constraintRow } from './CytoscapeGraph/nodeInfo';

const CONSTRAINT_LABELS = { foreignKey: 'Foreign key', unique: 'Unique', index: 'Index', check: 'Check' };

/** `withValues` is false where the values can be edited next to it. */
export default function UmlSummary({ detail, withValues = true }: { detail: ClassifierDetail; withValues?: boolean }) {
  const { classifier, specializations, usedBy } = detail;
  // `dico::Preserved` holds what the converter could not place, for itself.
  const stereotypes = !withValues ? [] : Object.entries(classifier.appliedStereotypes ?? {}).filter(([key]) => key !== 'dico::Preserved');
  const constraints = tableConstraints(classifier.ownedRules);
  if (stereotypes.length + constraints.length + specializations.length + usedBy.length === 0) return null;

  return (
    <section aria-label="In the UML model" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760, marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
      {stereotypes.length > 0 && (
        <Part title="Values by stereotype">
          <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {stereotypes.map(([key, tags]) => {
              const [profile, name] = key.split('::');
              const values = Object.entries(tags ?? {});
              return (
                <div key={key}>
                  <dt style={{ fontSize: 'var(--fs-sm)' }}>«{name}» <span style={{ color: 'var(--text-subtle)', fontSize: 'var(--fs-xs)' }}>{profile}</span></dt>
                  {values.length === 0 && <dd style={{ ...row, color: 'var(--text-subtle)' }}>No values</dd>}
                  {values.map(([tag, value]) => (
                    <dd key={tag} style={row}><span style={{ color: 'var(--text-muted)' }}>{tag}</span> = {text(value)}</dd>
                  ))}
                </div>
              );
            })}
          </dl>
        </Part>
      )}
      {constraints.length > 0 && (
        <Part title="Table constraints">
          <ul>{constraints.map((c, i) => (
            <li key={c.name ?? i} style={row}><span style={{ color: 'var(--text-muted)' }}>{CONSTRAINT_LABELS[c.kind]}</span> {constraintRow(c).label}</li>
          ))}</ul>
        </Part>
      )}
      {specializations.length > 0 && (
        <Part title="Extended or implemented by">
          <ul>{specializations.map((s) => <li key={s.id ?? s.name} style={row}><EntityLink to={s} /></li>)}</ul>
        </Part>
      )}
      {usedBy.length > 0 && (
        <Part title="Type of">
          <ul>{usedBy.map(({ classifier: c, attribute }) => (
            <li key={`${c.id ?? c.name}.${attribute}`} style={row}><EntityLink to={c} />.{attribute}</li>
          ))}</ul>
        </Part>
      )}
    </section>
  );
}

const row = { margin: 0, paddingLeft: 12, fontSize: 'var(--fs-sm)', lineHeight: 1.7, overflowWrap: 'anywhere' } as const;

const text = (value: unknown): string => (Array.isArray(value) ? value.map(text).join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h3 style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', fontWeight: 600, margin: '0 0 6px' }}>{title}</h3>
    {children}
  </div>
);

const EntityLink = ({ to }: { to: TypeRef }) => (
  <Link to={`/packages/${to.package}/entities/${to.name}`} style={{ color: 'var(--accent)' }}>{to.name}</Link>
);
