/**
 * Physical (table) view element builder (#186/#187).
 *
 * Renders a compact DB schema model from what the `persistence` profile says:
 *   - Node = table (`Table.name`, or the class name). Compact: columns, their
 *     types and PK-FK-unique detail are in the info panel (#188).
 *   - FK edges = `ForeignKey` constraints, labelled with the join column(s).
 *   - Many-to-many = `MappedAssociation.joinTable` rendered as a join-table node
 *     bridging the two sides with FK edges.
 *   - Logical↔physical drift warnings are overlaid by #187 (buildDriftEdges).
 *
 * Pure function of (nodes, edges, parentMapping) — unit-tested in isolation.
 */
import type { ElementDefinition } from 'cytoscape';
import { tableConstraints, tagFlag, tagText } from '../../utils/umlElement';
import type { DiagramEdge, DiagramNode } from './diagramModel';
import { classifierData } from './mapGraphDataToCytoscape';
import { nodeLabel } from './umlLabel';
import { detectDrift, buildDriftEdges, pairKey } from './physicalDrift';

const ASSOCIATION = 'persistence::MappedAssociation';

/**
 * Embeddable classes have no table of their own — they are
 * mapped into the owner's table — so the physical view excludes them.
 */
export function isEmbeddable(node: DiagramNode): boolean {
  return tagFlag(node.data, 'persistence::MappedClass', 'embeddable');
}

/** Table name shown on a physical node: the one stated, else the class name. */
export function physicalTableName(node: DiagramNode): string {
  return tagText(node.data, 'persistence::Table', 'name') ?? node.label;
}

/**
 * Resolve a referenced table name to a node id. FK constraints reference a
 * table by its physical name; we match the table name first, then fall
 * back to the class name so unmapped entities still link up.
 */
export function buildTableIndex(nodes: DiagramNode[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const n of nodes) {
    index.set(physicalTableName(n), n.id);
    index.set(n.label, n.id); // entity-name fallback
  }
  return index;
}

/**
 * FK edges from each class's `ForeignKey` constraints (#186). An FK whose
 * entity pair is in `inDbMissingKeys` (no matching logical relationship, #187)
 * is flagged as drift so the stylesheet renders it as a warning.
 */
export function buildFkEdges(
  nodes: DiagramNode[],
  tableIndex: Map<string, string>,
  inDbMissingKeys: Set<string> = new Set(),
): ElementDefinition[] {
  const edges: ElementDefinition[] = [];
  for (const node of nodes) {
    const fks = tableConstraints(node.data?.ownedRules).filter((c) => c.kind === 'foreignKey');
    fks.forEach((fk, i) => {
      const refTable = fk.table;
      if (!refTable) return;
      const targetId = tableIndex.get(refTable);
      if (!targetId || targetId === node.id) return; // off-canvas / self — skip
      const localCols = fk.columns.join(', ');
      const refCols = fk.referencedColumns.join(', ');
      const baseLabel = localCols && refCols ? `${localCols} → ${refCols}` : localCols || refCols || 'FK';
      const driftInDb = inDbMissingKeys.has(pairKey(node.id, targetId));
      edges.push({
        group: 'edges',
        data: {
          id: `fk:${node.id}:${fk.name || `${i}`}`,
          source: node.id,
          target: targetId,
          edgeKind: 'fk',
          viewMode: 'physical',
          label: driftInDb ? `${baseLabel}\nin DB, missing from model` : baseLabel,
          constraintName: fk.name ?? '',
          // #187 drift flag: FK present in DB with no logical relationship.
          driftInDb,
          ...(driftInDb ? { driftKind: 'in-db-missing' } : {}),
          sourceEndLabel: '',
          targetEndLabel: '',
        },
      });
    });
  }
  return edges;
}

/**
 * Join-table nodes + their FK edges for many-to-many relationships (#186).
 * An association mapped to a join table becomes a synthetic join-table node
 * bridging both endpoint tables, with the join / inverse-join columns labelling
 * each FK edge.
 */
export function buildJoinTables(edges: DiagramEdge[], nodes: DiagramNode[]): ElementDefinition[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: ElementDefinition[] = [];

  for (const edge of edges) {
    const joinTable = tagText(edge, ASSOCIATION, 'joinTable');
    if (!joinTable) continue;
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;

    const jtId = `jt:${edge.id}`;
    out.push({
      group: 'nodes',
      data: {
        id: jtId,
        label: joinTable,
        displayLabel: joinTable,
        type: 'jointable',
        viewMode: 'physical',
        description: `Join table for ${edge.label || 'many-to-many'}`,
      },
    });

    const joinColumns = tagText(edge, ASSOCIATION, 'joinColumns') ?? '';
    const inverseJoinColumns = tagText(edge, ASSOCIATION, 'inverseJoinColumns') ?? '';
    out.push({
      group: 'edges',
      data: {
        id: `fk:${jtId}:src`,
        source: jtId,
        target: edge.source,
        edgeKind: 'fk',
        viewMode: 'physical',
        label: joinColumns,
        sourceEndLabel: '',
        targetEndLabel: '',
      },
    });
    out.push({
      group: 'edges',
      data: {
        id: `fk:${jtId}:tgt`,
        source: jtId,
        target: edge.target,
        edgeKind: 'fk',
        viewMode: 'physical',
        label: inverseJoinColumns,
        sourceEndLabel: '',
        targetEndLabel: '',
      },
    });
  }
  return out;
}

export function buildPhysicalElements(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  parentMapping?: Record<string, string>,
): ElementDefinition[] {
  const elements: ElementDefinition[] = [];

  // Embeddables have no physical table — drop them from the table model entirely
  // (nodes, FK resolution, join tables and drift).
  const tableNodes = nodes.filter((n) => !isEmbeddable(n));

  for (const node of tableNodes) {
    const tableName = physicalTableName(node);
    elements.push({
      group: 'nodes',
      data: {
        // `label` stays the entity name, which its page is found by.
        ...classifierData(node, parentMapping),
        displayLabel: nodeLabel({ keywords: ['table'], labelBody: tableName }),
        labelBody: tableName,
        keywords: ['table'],
        viewMode: 'physical',
        constraints: tableConstraints(node.data?.ownedRules),
      },
    });
  }

  // An edge to one of them would lead nowhere, which Cytoscape refuses to draw.
  const tableIds = new Set(tableNodes.map((n) => n.id));
  const tableEdges = edges.filter((e) => tableIds.has(e.source) && tableIds.has(e.target));

  const tableIndex = buildTableIndex(tableNodes);

  // Logical↔physical drift overlay (#187), computed once and applied both ways:
  // FK-without-relationship flags the FK edge; relationship-without-FK adds a
  // dashed warning edge.
  const drift = detectDrift(tableNodes, tableEdges, tableIndex);
  const inDbMissingKeys = new Set(
    drift.inDbMissing.map((p) => pairKey(p.sourceId, p.targetId)),
  );

  elements.push(...buildFkEdges(tableNodes, tableIndex, inDbMissingKeys));
  elements.push(...buildJoinTables(tableEdges, tableNodes));
  elements.push(...buildDriftEdges(drift));

  return elements;
}
