/** The rows of a case: its entities one below the other, each with its fields. */
import type { CaseNode, MetadataEntry, ResolvedAttribute, ResolvedNode } from '../../../../types';

interface Row {
  /** The path of an entity, or `<path of its entity>#attr:<name>`. */
  path: string;
  notes: MetadataEntry[];
}
export interface EntityRow extends Row {
  kind: 'entity';
  node: ResolvedNode;
  fields: FieldRow[];
  children: EntityRow[];
}
export interface FieldRow extends Row {
  kind: 'field';
  attribute: ResolvedAttribute;
  owner: ResolvedNode;
}
export type CaseRow = EntityRow | FieldRow;

/** Linked to the case, and not in it. */
export const isOut = (n: ResolvedNode): boolean => !!n.isExpandable || !!n.isTooDeep;
/** In the case, at the place this row is about. */
export const isIn = (n: ResolvedNode): boolean => !isOut(n) && !n.alreadyAt;

/** How it is linked to the one above it: `customer of Order`. */
export function linkOf(node: ResolvedNode, byPath: Map<string, ResolvedNode>): string {
  const parent = byPath.get(parentOf(node.path))?.entityName ?? '';
  if (node.relation === 'generalization' || node.relation === 'realization') return `${node.navName ?? 'linked to'} ${parent}`;
  return node.navName ? `${node.navName} of ${parent}` : `linked to ${parent}`;
}

export const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

export function buildTree(nodes: ResolvedNode[], said: CaseNode[] = []): EntityRow[] {
  const notes = new Map(said.map((n) => [n.path, n.metadata ?? []]));
  const rows = new Map(nodes.map((node): [string, EntityRow] => [node.path, {
    kind: 'entity', path: node.path, node, children: [], notes: notes.get(node.path) ?? [],
    // Shown once, where the entity is.
    fields: node.alreadyAt ? [] : (node.attributes ?? []).map((attribute) => ({
      kind: 'field', path: `${node.path}#attr:${attribute.name}`, attribute, owner: node, notes: notes.get(`${node.path}/${attribute.name}`) ?? [],
    })),
  }]));
  const top: EntityRow[] = [];
  for (const row of rows.values()) (rows.get(parentOf(row.path))?.children ?? top).push(row);
  // The parts first: they are what the case is made of. Adding an entity doesn't move it.
  const byLink = (a: EntityRow, b: EntityRow) => Number(!!b.node.isComposition) - Number(!!a.node.isComposition) || a.path.localeCompare(b.path);
  rows.forEach((row) => row.children.sort(byLink));
  return top;
}

/** What to save at a path for its entity to be in the case, or not. Parts are in unless told otherwise, the rest is out. */
export const scopeFor = (node: ResolvedNode, isWanted: boolean): Pick<CaseNode, 'traverse' | 'exclude'> => ({
  exclude: undefined,
  traverse: isWanted ? (node.isComposition && !node.isTooDeep ? undefined : true) : (node.isComposition ? false : undefined),
});
