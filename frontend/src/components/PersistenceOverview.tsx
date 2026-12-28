/**
 * How a class, its attributes and its associations are stored: the values of
 * their Persistence stereotypes in one place. Read-only; each links to the
 * block where it is edited.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ClassifierDetail, StereotypeList, UmlAssociation } from '../types/uml';
import { Row, storedOf, Values, type Stored } from './definition/StoredValues';
import { blockId, STEREOTYPES_ID } from './definition/StereotypeBlock';

const PROFILE = 'persistence::';

/** An association belongs to the class at its second end. Its page is in the package that has it, under an end of that package. */
function associationOf(a: UmlAssociation) {
  const [to, from] = a.memberEnds;
  const local = [from, to].find((end) => end.type?.package === a.package) ?? from;
  return { name: `${from.type?.name} → ${to.type?.name}`, role: to.name, path: `/packages/${a.package}/entities/${local.type?.name}/relationships/${a.id}` };
}

export default function PersistenceOverview({ detail, list, canEdit = true }: { detail: ClassifierDetail; list: StereotypeList; canEdit?: boolean }) {
  const { classifier, associations } = detail;
  const own = storedOf(classifier, list, PROFILE);
  const definition = (id: string) => ({ search: '?tab=metadata', hash: `#${id}` });
  const attributes = (classifier.ownedAttributes ?? []).map((a) => ({
    id: a.id ?? a.name!, name: a.name!, role: undefined, stored: storedOf(a, list, PROFILE), path: `/packages/${classifier.package}/entities/${classifier.name}/attributes/${a.name}`,
  }));
  const links = associations.map((a) => {
    // An end can say which attributes it is matched on; it is edited with the association.
    const stored = [a, ...a.memberEnds].flatMap((e) => storedOf(e, list, PROFILE));
    return { id: a.id ?? a.memberEnds.map((e) => e.name).join(), stored, ...associationOf(a) };
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 900 }}>
      <Part title="Class">
        {own.length === 0 ? (
          <p style={quiet}>Stored the default way.{canEdit && <> <Link style={link} to={definition(STEREOTYPES_ID)}>Add a Persistence stereotype</Link></>}</p>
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
