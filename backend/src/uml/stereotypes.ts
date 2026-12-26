/** Stereotype ids (`aggregate-root`) and UML names (`ddd::AggregateRoot`). */
import { DDD_PROFILE } from '../metamodel/dddProfile.js';
import { resolveProfiles } from '../metamodel/resolveProfiles.js';
import type { Profile } from '../metamodel/types.js';
import type { UmlStereotype } from './types.js';

export const BUILT_IN_PROFILES: readonly Profile[] = [DDD_PROFILE];

export const pascal = (text: string): string =>
  text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Unnamed';

const kebab = (name: string): string => name.replace(/(?!^)(\p{Lu})/gu, '-$1').toLowerCase();

export const stereotypeId = (s: Pick<UmlStereotype, 'name' | 'alias'>): string => s.alias ?? kebab(s.name);

/** `alias` only when the name alone doesn't lead back to the id. */
export const aliasFor = (id: string, name: string): { alias?: string } => (kebab(name) === id ? {} : { alias: id });

/** `base`, or `base2`, `base3`… when it is taken. Marks the result as taken. */
export function unique(base: string, taken: Set<string>): string {
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base}${i}`;
  taken.add(name);
  return name;
}

/** Names for a profile's stereotypes, in order: two ids may give the same name. */
export function stereotypeNames(ids: string[], known: ReadonlyMap<string, string> = new Map()): Map<string, string> {
  const taken = new Set<string>(ids.flatMap((id) => known.get(id) ?? []));
  return new Map(ids.map((id) => [id, known.get(id) ?? unique(pascal(id), taken)]));
}

/** Built-in profiles in use: applied by the project, or extended by one of its profiles. */
export function builtInsInUse(applied: string[], profiles: Profile[]): Profile[] {
  const wanted = new Set([...applied, ...profiles.flatMap((p) => p.extends ?? [])]);
  const own = new Set(profiles.map((p) => p.name));
  return BUILT_IN_PROFILES.filter((p) => wanted.has(p.name) && !own.has(p.name));
}

/** Property names of each profile stereotype, with those inherited from its parents. */
export function profilePropertyNames(profiles: Profile[]): Map<string, Set<string>> {
  const names = new Map(profiles.flatMap((p) => (p.stereotypes ?? []).map((s): [string, Set<string>] =>
    [s.name, new Set((s.properties ?? []).map((x) => x.name))])));
  for (const s of resolveProfiles(profiles).stereotypes) names.set(s.name, new Set(s.properties.map((x) => x.name)));
  return names;
}
