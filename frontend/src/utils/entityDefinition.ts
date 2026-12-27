/**
 * What the entity's definition form edits, and how it is written back. The form
 * lists choices by kind, so what no longer fits a new kind is dropped on save.
 */
import type { Entity, MetadataEntry } from '../types';
import { generalizationsOf, stereotypesOf, type EntityKind } from './uml';

export interface EntityDefinition {
  kind: EntityKind;
  isAbstract: boolean;
  /** Ids. The first one is stored as the main one. */
  stereotypes: string[];
  /** Uuids or names, as stored. */
  extends: string[];
  implements: string[];
  literals: NonNullable<Entity['literals']>;
  metadata: MetadataEntry[];
}

export const canBeAbstract = (kind: EntityKind): boolean => kind === 'class' || kind === 'dataType';
const kindOf = (entity: Entity): EntityKind => entity.kind ?? 'class';

export function definitionOf(entity: Entity): EntityDefinition {
  return {
    kind: kindOf(entity),
    isAbstract: !!entity.isAbstract,
    stereotypes: stereotypesOf(entity),
    extends: generalizationsOf(entity),
    implements: entity.implements ?? [],
    literals: entity.literals ?? [],
    metadata: entity.metadata ?? [],
  };
}

export type ResolveEntity = (ref: string) => Entity | undefined;

export function entityResolver(all: Entity[]): ResolveEntity {
  const byName = new Map(all.map((e) => [e.name, e]));
  const byUuid = new Map(all.map((e) => [e.uuid, e]));
  return (ref) => byUuid.get(ref) ?? byName.get(ref);
}

/** References that suit the kind. One that can't be found is kept: it isn't ours to remove. */
export function refsOfKind(refs: string[], kind: EntityKind, resolve: ResolveEntity): string[] {
  return refs.filter((ref) => {
    const target = resolve(ref);
    return !target || kindOf(target) === kind;
  });
}

/** Entities this one could extend: the same kind, and not itself or one of its descendants. */
export function possibleParents(entity: Entity, kind: EntityKind, all: Entity[], resolve = entityResolver(all)): Entity[] {
  const descends = (from: Entity): boolean => {
    const seen = new Set<string>();
    const queue = [from];
    for (let e = queue.pop(); e; e = queue.pop()) {
      if (e.uuid === entity.uuid) return true;
      if (seen.has(e.uuid)) continue;
      seen.add(e.uuid);
      queue.push(...generalizationsOf(e).map(resolve).filter((p): p is Entity => !!p));
    }
    return false;
  };
  return all.filter((e) => kindOf(e) === kind && !descends(e));
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** `latest` with what `next` changes in `loaded`. */
export function withChanges(latest: Entity, loaded: Entity, next: Entity): Entity {
  const keys = [...new Set([...Object.keys(loaded), ...Object.keys(next)])] as Array<keyof Entity>;
  const changes = keys.filter((key) => !same(loaded[key], next[key])).map((key) => [key, next[key]]);
  return { ...latest, ...Object.fromEntries(changes) };
}

export function applyDefinition(entity: Entity, next: EntityDefinition, resolve: ResolveEntity): Entity {
  const { kind } = next;
  const [stereotype, ...additionalStereotypes] = next.stereotypes;
  const parents = refsOfKind(next.extends, kind, resolve);
  const interfaces = kind === 'class' ? refsOfKind(next.implements, 'interface', resolve) : [];
  const literals = next.literals
    .map(({ description, ...l }) => ({ ...l, name: l.name.trim(), ...(description?.trim() && { description: description.trim() }) }))
    .filter((l) => l.name);

  // An unchanged orm.extends stays where it is; a changed one must not contradict `extends`.
  const parentsChanged = !same(parents, generalizationsOf(entity));
  const metadata = parentsChanged
    ? next.metadata.flatMap((m) => (m.name !== 'orm.extends' ? [m] : parents[0] ? [{ ...m, value: parents[0] }] : []))
    : next.metadata;

  return {
    ...entity,
    // A plain class needs no kind; one that is written out stays.
    kind: kind === 'class' && !(entity.kind === 'class') ? undefined : kind,
    isAbstract: canBeAbstract(kind) && next.isAbstract ? true : entity.isAbstract === false ? false : undefined,
    stereotype,
    additionalStereotypes: additionalStereotypes.length > 0 ? additionalStereotypes : undefined,
    extends: parentsChanged ? (parents.length > 0 ? parents : undefined) : entity.extends,
    implements: interfaces.length > 0 ? interfaces : undefined,
    literals: kind === 'enumeration' && literals.length > 0 ? literals : undefined,
    metadata,
  };
}
