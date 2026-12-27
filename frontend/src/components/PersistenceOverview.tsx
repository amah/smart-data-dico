/**
 * How a class, its attributes and its associations are stored: the values of
 * their Persistence stereotypes in one place. Read-only; each links to the
 * block where it is edited.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ClassifierDetail, StereotypeList, UmlAssociation, UmlElement } from '../types/uml';
import { isYesNo, titleOf } from '../utils/classifierForm';
import { blockId, STEREOTYPES_ID } from './definition/StereotypeBlock';

/** One stereotype with its values, as text. */
interface Stored { key: string; title: string; values: Array<{ label: string; text?: string }> }

const text = (value: unknown): string => (Array.isArray(value) ? value.map(text).join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));

function storedOf(element: UmlElement, { stereotypes }: StereotypeList): Stored[] {
  return Object.entries(element.appliedStereotypes ?? {}).filter(([key]) => key.startsWith('persistence::')).map(([key, tags]) => {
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

/** An association belongs to the class at its second end. Its page is in the package that has it, under an end of that package. */
function associationOf(a: UmlAssociation) {
  const [to, from] = a.memberEnds;
  const local = [from, to].find((end) => end.type?.package === a.package) ?? from;
  return { name: `${from.type?.name} → ${to.type?.name}`, role: to.name, path: `/packages/${a.package}/entities/${local.type?.name}/relationships/${a.id}` };
}

export default function PersistenceOverview({ detail, list }: { detail: ClassifierDetail; list: StereotypeList }) {
  const { classifier, associations } = detail;
  const own = storedOf(classifier, list);
  const definition = (id: string) => ({ search: '?tab=metadata', hash: `#${id}` });
  const attributes = (classifier.ownedAttributes ?? []).map((a) => ({
    id: a.id ?? a.name!, name: a.name!, role: undefined, stored: storedOf(a, list), path: `/packages/${classifier.package}/entities/${classifier.name}/attributes/${a.name}`,
  }));
  const links = associations.map((a) => {
    // An end can say which attributes it is matched on; it is edited with the association.
    const stored = [a, ...a.memberEnds].flatMap((e) => storedOf(e, list));
    return { id: a.id ?? a.memberEnds.map((e) => e.name).join(), stored, ...associationOf(a) };
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 900 }}>
      <Part title="Class">
        {own.length === 0 ? (
          <p style={quiet}>Stored the default way. <Link style={link} to={definition(STEREOTYPES_ID)}>Add a Persistence stereotype</Link></p>
        ) : (
          <ul>{own.map((s) => (
            <Row key={s.key} name={<Link style={link} to={definition(blockId(s.key))}>{s.title}</Link>}><Values values={s.values} /></Row>
          ))}</ul>
        )}
      </Part>
      {attributes.length > 0 && <Part title="Attributes"><Elements items={attributes} mono /></Part>}
      {links.length > 0 && <Part title="Associations"><Elements items={links} /></Part>}
    </div>
  );
}

interface Item { id: string; name: string; role?: string; path: string; stored: Stored[] }

/** Those with values first, a row each, then the names of the others. */
function Elements({ items, mono }: { items: Item[]; mono?: boolean }) {
  const used = items.filter((i) => i.stored.length > 0);
  const others = items.filter((i) => i.stored.length === 0);
  const font = mono ? 'mono' : undefined;
  return (
    <>
      <ul>{used.map((i) => (
        <Row key={i.id} name={<><Link className={font} style={link} to={`${i.path}#${blockId(i.stored[0].key)}`}>{i.name}</Link>{i.role && <Role>{i.role}</Role>}</>}>
          {i.stored.map((s) => (
            <div key={s.key}><Link style={{ ...link, color: 'var(--text-muted)' }} aria-label={`${s.title} of ${i.name}`} to={`${i.path}#${blockId(s.key)}`}>{s.title}</Link> <Values values={s.values} /></div>
          ))}
        </Row>
      ))}</ul>
      {others.length > 0 && (
        <p style={{ ...quiet, marginTop: used.length > 0 ? 8 : 0 }}>
          Stored the default way: {others.map((i, n) => (
            <span key={i.id}>{n > 0 && ', '}<Link className={font} style={link} to={`${i.path}#${STEREOTYPES_ID}`}>{i.name}</Link>{i.role && <Role>{i.role}</Role>}</span>
          ))}
        </p>
      )}
    </>
  );
}

const link = { color: 'var(--accent)' } as const;
const quiet = { margin: 0, fontSize: 'var(--fs-sm)', lineHeight: 1.8, color: 'var(--text-muted)' } as const;

const Role = ({ children }: { children: ReactNode }) => <span style={{ color: 'var(--text-subtle)', fontSize: 'var(--fs-xs)' }}> ({children})</span>;

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title}>
    <h2 style={{ margin: '0 0 6px', fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{title}</h2>
    {children}
  </section>
);

const Row = ({ name, children }: { name: ReactNode; children: ReactNode }) => (
  <li style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 16px', padding: '6px 0', borderTop: '1px solid var(--border)', fontSize: 'var(--fs-sm)', lineHeight: 1.6 }}>
    <div style={{ flex: '0 0 200px', overflowWrap: 'anywhere' }}>{name}</div>
    <div style={{ flex: '1 1 260px', minWidth: 0 }}>{children}</div>
  </li>
);

const Values = ({ values }: { values: Stored['values'] }) => (
  <span style={{ overflowWrap: 'anywhere' }}>
    {values.length === 0 && <span style={{ color: 'var(--text-subtle)' }}>no values</span>}
    {values.map((v, i) => (
      <span key={v.label}>{i > 0 && <span style={{ color: 'var(--text-subtle)' }}> · </span>}{v.text === undefined ? v.label : <>{v.label}: <span className="mono">{v.text}</span></>}</span>
    ))}
  </span>
);
