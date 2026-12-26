/**
 * OrmInheritancePanel — shows an entity's ORM inheritance tree, derived from the
 * `extends` (or the older `orm.extends` metadata): the ancestor chain (this → … → root) and the
 * direct subclasses. Read-only; no model concept beyond the metadata reference.
 */
import { Link } from 'react-router-dom';
import { Chip, Icon } from './ui';
import type { Entity } from '../types';
import { generalizationsOf } from '../utils/uml';

export interface EntityRef { entity: Entity; service: string; }


export default function OrmInheritancePanel({ current, all }: { current: Entity; all: EntityRef[] }) {
  const byUuid = new Map(all.map(r => [r.entity.uuid, r]));
  const byName = new Map(all.map(r => [r.entity.name, r]));
  const resolve = (ref: string): EntityRef | undefined => byUuid.get(ref) || byName.get(ref);

  // Nearest supertypes first. Each is listed once, which also ends a cycle
  // (the validator reports those).
  const ancestors: EntityRef[] = [];
  const seen = new Set<string>([current.uuid || current.name]);
  let level: Entity[] = [current];
  while (level.length > 0) {
    const parents = level.flatMap(generalizationsOf).map(resolve).filter((p): p is EntityRef => {
      const id = p && (p.entity.uuid || p.entity.name);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    ancestors.push(...parents);
    level = parents.map(p => p.entity);
  }

  // Direct subclasses (entities whose supertype resolves to current).
  const curIds = new Set([current.uuid, current.name].filter(Boolean));
  const children = all.filter(r => generalizationsOf(r.entity).some(ref => {
    const target = resolve(ref);
    return target ? curIds.has(target.entity.uuid) || curIds.has(target.entity.name) : false;
  }));

  if (ancestors.length === 0 && children.length === 0) return null; // not part of any hierarchy

  const link = (r: EntityRef) => (
    <Link key={r.entity.uuid || r.entity.name} to={`/packages/${r.service}/entities/${r.entity.name}`} style={{ textDecoration: 'none' }}>
      <Chip soft>{r.entity.name}</Chip>
    </Link>
  );

  return (
    <section style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border)' }}>
        <Icon name="link" size={12} style={{ color: 'var(--text-subtle)' }} />
        <h2 className="uppercase" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', letterSpacing: '0.06em', fontWeight: 600, margin: 0 }}>
          ORM inheritance
        </h2>
      </header>
      <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {ancestors.length > 0 && (
          <div>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginBottom: 6 }}>Supertypes (root last)</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Chip mono soft>{current.name}</Chip>
              {ancestors.map(a => (<span key={a.entity.uuid || a.entity.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: 'var(--text-subtle)' }}>▸</span>{link(a)}
              </span>))}
            </div>
          </div>
        )}
        {children.length > 0 && (
          <div>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginBottom: 6 }}>Subclasses</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{children.map(link)}</div>
          </div>
        )}
      </div>
    </section>
  );
}
