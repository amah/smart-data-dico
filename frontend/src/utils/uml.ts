/**
 * Reads UML facts from entities and relationships, whichever spelling the
 * project uses. Mirrors `backend/src/models/umlStructure.ts`.
 */
import { Cardinality } from '../types';
import type { AggregationKind, Entity, EntityKind, Relationship, RelationshipEnd, RelationshipEndNamed, Stereotype } from '../types';

export type { EntityKind };

type End = Pick<RelationshipEnd, 'cardinality' | 'multiplicity' | 'aggregation' | 'stereotype'>;

export const MULTIPLICITY_PATTERN = /^\s*(?:\d+\.\.)?(?:\d+|\*)\s*$/;
export const MULTIPLICITY_HELP = 'Use for example 1, *, 0..1, 1..* or 2..5';

/** `1`, `*`, `0..1`, `1..*`, `2..5`. Null when it isn't a multiplicity. */
export function parseMultiplicity(text: string): { lower: number; upper: number } | null {
  if (!MULTIPLICITY_PATTERN.test(text)) return null;
  const [first, second] = text.trim().split('..');
  const upperText = second ?? first;
  const upper = upperText === '*' ? Infinity : Number(upperText);
  const lower = second !== undefined ? Number(first) : upper === Infinity ? 0 : upper;
  return upper >= 1 && lower <= upper ? { lower, upper } : null;
}

export function multiplicityOf(end: End): string {
  return end.multiplicity ?? (end.cardinality === Cardinality.MANY ? '*' : '1');
}

/** Both ends, e.g. `1 → 0..*`. */
export function multiplicityPair(rel: Pick<Relationship, 'source' | 'target'>): string {
  return `${multiplicityOf(rel.source)} → ${multiplicityOf(rel.target)}`;
}

export function aggregationOf(end: Pick<End, 'aggregation' | 'stereotype'>): AggregationKind {
  return end.aggregation ?? (end.stereotype === 'composition' ? 'composite' : 'none');
}

/**
 * What an association is to a reader: `embedded` when one end is a part that lives inside the other, `reference` when
 * attributes hold the other end, else a plain `association`.
 */
export function relationshipKindOf(rel: Pick<Relationship, 'type' | 'source' | 'target' | 'ends'>): 'embedded' | 'reference' | 'association' | 'lineage' {
  if (rel.type === 'lineage') return 'lineage';
  if ([rel.ends?.[0] ?? rel.source, rel.ends?.[1] ?? rel.target].some((end) => aggregationOf(end) === 'composite')) return 'embedded';
  return [rel.source, rel.target].some((end) => end.referenceAttributes?.length) ? 'reference' : 'association';
}

/** Superclasses, by uuid or name. */
export function generalizationsOf(entity: Pick<Entity, 'extends' | 'metadata'> | undefined): string[] {
  if (entity?.extends?.length) return entity.extends;
  const orm = entity?.metadata?.find((m) => m.name === 'orm.extends')?.value;
  return typeof orm === 'string' && orm ? [orm] : [];
}

/** Set an end's multiplicity. Unchanged text leaves the end as it was stored. */
export function setMultiplicity<T extends End>(end: T, text: string): T {
  const parsed = parseMultiplicity(text);
  if (!parsed || text.trim() === multiplicityOf(end)) return end;
  return { ...end, multiplicity: text.trim(), cardinality: parsed.upper === 1 ? Cardinality.ONE : Cardinality.MANY };
}

/** The change to send when both multiplicities were edited; a relationship can be stored in two shapes. */
export function withMultiplicities(rel: Relationship, source: string, target: string): Pick<Relationship, 'source' | 'target' | 'ends'> {
  return {
    source: setMultiplicity(rel.source, source),
    target: setMultiplicity(rel.target, target),
    ...(rel.ends && rel.ends.length >= 2 && {
      ends: [setMultiplicity<RelationshipEndNamed>(rel.ends[0], source), setMultiplicity<RelationshipEndNamed>(rel.ends[1], target)],
    }),
  };
}

export const KIND_LABELS: Record<EntityKind, string> = {
  class: 'Class',
  interface: 'Interface',
  dataType: 'Data type',
  enumeration: 'Enumeration',
};

export const METACLASS_OF_KIND = { class: 'Class', interface: 'Interface', dataType: 'DataType', enumeration: 'Enumeration' } as const;
export const KIND_OF_METACLASS: Record<string, EntityKind | undefined> =
  Object.fromEntries((Object.keys(METACLASS_OF_KIND) as EntityKind[]).map((kind) => [METACLASS_OF_KIND[kind], kind]));

type Stereotyped = Pick<Entity, 'stereotype' | 'additionalStereotypes'>;

/** All stereotypes of an element, by id. */
export function stereotypesOf(element: Stereotyped | undefined): string[] {
  return [...new Set([element?.stereotype, ...(element?.additionalStereotypes ?? [])].filter((s): s is string => !!s))];
}

/** Stereotype definitions by id. */
export type StereotypesById = ReadonlyMap<string, Pick<Stereotype, 'name' | 'showInDiagrams'>>;

export const stereotypesById = (list: Stereotype[]): StereotypesById => new Map(list.map((s) => [s.id, s]));

/** Of these stereotypes, those a diagram shows: some only record data, such as a security level. */
export function shownInDiagrams(ids: string[], known?: StereotypesById): string[] {
  return ids.filter((id) => known?.get(id)?.showInDiagrams !== false);
}

/** What UML writes between « and » above the name. A plain class has nothing. */
export function umlKeywords(kind: EntityKind | undefined, stereotypes: string[], known?: StereotypesById): string[] {
  return [
    ...(kind && kind !== 'class' ? [kind] : []),
    ...stereotypes.map((id) => known?.get(id)?.name ?? id),
  ];
}

/** The metaclasses each kind is an instance of. Mirrors `backend/src/metamodel/umlCore.ts`. */
const METACLASSES_OF_KIND: Record<EntityKind, string[]> = {
  class: ['Class', 'Classifier', 'NamedElement', 'Element'],
  interface: ['Interface', 'Classifier', 'NamedElement', 'Element'],
  dataType: ['DataType', 'Classifier', 'NamedElement', 'Element'],
  enumeration: ['Enumeration', 'DataType', 'Classifier', 'NamedElement', 'Element'],
};

export function stereotypeFitsKind(stereotype: Pick<Stereotype, 'metaclass'>, kind: EntityKind): boolean {
  return !stereotype.metaclass || METACLASSES_OF_KIND[kind].includes(stereotype.metaclass);
}
