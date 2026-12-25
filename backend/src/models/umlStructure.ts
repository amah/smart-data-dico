/**
 * UML structure on entities and relationship ends: exact multiplicities,
 * aggregation, generalization, realization and classifier kinds.
 *
 * All of it is optional. The older spellings stay valid and are read as the
 * same facts: `cardinality: one|many`, the `composition` end stereotype and
 * `orm.extends` metadata.
 *
 * Mirrored for display in `frontend/src/utils/uml.ts`.
 */
import type { Entity, Relationship, RelationshipEnd, RelationshipEndNamed } from './EntitySchema.js';

/** `one` / `many`, as in `Cardinality` (a runtime import would be circular). */
type OneOrMany = RelationshipEnd['cardinality'];

export const ENTITY_KINDS = ['class', 'interface', 'dataType', 'enumeration'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export const AGGREGATION_KINDS = ['none', 'shared', 'composite'] as const;
export type AggregationKind = (typeof AGGREGATION_KINDS)[number];

/** The UML metaclass an entity is an instance of. */
export const METACLASS_OF_KIND: Record<EntityKind, string> = {
  class: 'Class',
  interface: 'Interface',
  dataType: 'DataType',
  enumeration: 'Enumeration',
};

export interface EnumerationLiteral {
  name: string;
  description?: string;
}

type End = Pick<RelationshipEnd, 'cardinality' | 'multiplicity' | 'aggregation' | 'stereotype'>;

/** `1`, `*`, `0..1`, `1..*`, `2..5`. Null when it isn't a multiplicity. `upper` is Infinity for `*`. */
export function parseMultiplicity(value: unknown): { lower: number; upper: number } | null {
  const match = /^(?:(\d+)\.\.)?(\d+|\*)$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const upper = match[2] === '*' ? Infinity : Number(match[2]);
  const lower = match[1] !== undefined ? Number(match[1]) : upper === Infinity ? 0 : upper;
  return upper >= 1 && lower <= upper ? { lower, upper } : null;
}

export function multiplicityOf(end: End): string {
  if (end.multiplicity !== undefined && parseMultiplicity(end.multiplicity)) return String(end.multiplicity).trim();
  return end.cardinality === 'many' ? '*' : '1';
}

/** Set on the end of the whole: `composite` owns its parts, `shared` only groups them. */
export function aggregationOf(end: Pick<End, 'aggregation' | 'stereotype'>): AggregationKind {
  return end.aggregation ?? (end.stereotype === 'composition' ? 'composite' : 'none');
}

/** All stereotypes of an element, by id. */
export function stereotypesOf(element: { stereotype?: string; additionalStereotypes?: string[] }): string[] {
  return [...new Set([element.stereotype, ...(element.additionalStereotypes ?? [])].filter((s): s is string => !!s))];
}

/** Superclasses, by uuid or name. */
export function generalizationsOf(entity: Pick<Entity, 'extends' | 'metadata'>): string[] {
  if (Array.isArray(entity.extends) && entity.extends.length > 0) return entity.extends;
  const orm = entity.metadata?.find((m) => m.name === 'orm.extends')?.value;
  return typeof orm === 'string' && orm ? [orm] : [];
}

/** The one/many view of an end. An exact multiplicity decides it when there is one. */
export function withCardinality<T extends End>(end: T): T {
  const exact = end.multiplicity === undefined ? null : parseMultiplicity(end.multiplicity);
  if (!exact) return end;
  const cardinality = (exact.upper === 1 ? 'one' : 'many') as OneOrMany;
  const multiplicity = String(end.multiplicity).trim(); // YAML reads `1` as a number
  return end.cardinality === cardinality && end.multiplicity === multiplicity ? end : { ...end, cardinality, multiplicity };
}

export function relationshipStructureErrors(rel: Relationship): string[] {
  const errors: string[] = [];
  const ends: Array<RelationshipEnd | RelationshipEndNamed> = rel.ends && rel.ends.length >= 2
    ? rel.ends.slice(0, 2)
    : [rel.source, rel.target].filter(Boolean);
  for (const end of ends) {
    if (end.multiplicity !== undefined && !parseMultiplicity(end.multiplicity)) {
      errors.push(`Multiplicity '${end.multiplicity}' is not valid. Use for example 1, *, 0..1, 1..* or 2..5`);
    }
    if (end.aggregation !== undefined && !AGGREGATION_KINDS.includes(end.aggregation)) {
      errors.push(`Aggregation '${end.aggregation}' is not one of ${AGGREGATION_KINDS.join(', ')}`);
    }
  }
  if (errors.length > 0) return errors;
  if (ends.length === 2 && ends.every((end) => aggregationOf(end) !== 'none')) {
    errors.push('Only one end can be the whole of an aggregation or composition');
  }
  for (const end of ends) {
    if (end.aggregation === 'composite' && parseMultiplicity(multiplicityOf(end))!.upper > 1) {
      errors.push(`A part belongs to at most one whole, so the composite end can't have multiplicity ${multiplicityOf(end)}`);
    }
  }
  return errors;
}

/** Problems visible on one entity on its own; references are checked project-wide. */
export function entityStructureErrors(entity: Entity): string[] {
  const errors: string[] = [];
  const refs = (key: 'extends' | 'implements') => {
    const value: unknown = entity[key];
    if (value !== undefined && !(Array.isArray(value) && value.every((v) => typeof v === 'string' && v))) {
      errors.push(`\`${key}\` must be a list of entity uuids or names`);
    }
  };
  refs('extends');
  refs('implements');
  if (entity.kind !== undefined && !ENTITY_KINDS.includes(entity.kind)) {
    errors.push(`Kind '${entity.kind}' is not one of ${ENTITY_KINDS.join(', ')}`);
  }
  if (entity.isAbstract !== undefined && typeof entity.isAbstract !== 'boolean') errors.push('`isAbstract` must be true or false');
  if (entity.literals !== undefined) {
    const literals: unknown = entity.literals;
    if (entity.kind !== 'enumeration') errors.push('Only an enumeration can have `literals`');
    if (!Array.isArray(literals) || !literals.every((l) => typeof l?.name === 'string' && l.name)) {
      errors.push('`literals` must be a list of entries with a `name`');
    } else if (new Set(literals.map((l) => l.name)).size < literals.length) {
      errors.push('Two literals have the same name');
    }
  }
  return errors;
}
