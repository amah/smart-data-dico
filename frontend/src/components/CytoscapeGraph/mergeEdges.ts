/**
 * One edge per pair of classifiers (#bidi).
 *
 * Two associations between the same pair often describe the same link, once from
 * each side, so the diagram draws a single edge with what either of them says.
 * The physical view uses foreign keys instead, so it doesn't apply there.
 */
import type { DiagramEdge, DiagramEnd } from './diagramModel';

export interface MergedDiagramEdge extends DiagramEdge {
  /** Ids of every association in this edge (1+). */
  associationIds: string[];
}

const STRENGTH = { none: 0, shared: 1, composite: 2 };

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function mergeEnds(ends: DiagramEnd[]): DiagramEnd {
  const aggregation = ends.map((e) => e.aggregation ?? 'none').sort((a, b) => STRENGTH[b] - STRENGTH[a])[0];
  return {
    name: ends.find((e) => e.name?.trim())?.name,
    multiplicity: ends.find((e) => e.multiplicity)?.multiplicity,
    ...(aggregation !== 'none' && { aggregation }),
  };
}

export function mergeEdges(edges: DiagramEdge[]): MergedDiagramEdge[] {
  const groups = new Map<string, DiagramEdge[]>();
  for (const e of edges) {
    const key = pairKey(e.source, e.target);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    const isFlipped = (e: DiagramEdge) => e.source !== first.source;
    const mapped = group.find((e) => e.appliedStereotypes?.['persistence::MappedAssociation']) ?? first;
    return {
      ...first,
      associationIds: group.map((e) => e.id),
      sourceEnd: mergeEnds(group.map((e) => (isFlipped(e) ? e.targetEnd : e.sourceEnd))),
      targetEnd: mergeEnds(group.map((e) => (isFlipped(e) ? e.sourceEnd : e.targetEnd))),
      appliedStereotypes: mapped.appliedStereotypes,
    };
  });
}
