/**
 * Reads UML facts from entities and relationships, whichever spelling the
 * project uses. Mirrors `backend/src/models/umlStructure.ts`.
 */
import { Cardinality } from '../types';
import type { AggregationKind, Entity, Relationship, RelationshipEnd, RelationshipEndNamed } from '../types';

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
