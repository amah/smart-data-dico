/**
 * Per-mode info-panel payload builder (#188, Decision 2 — compact nodes).
 *
 * Nodes stay compact in every view; the selected-node detail in the info panel
 * varies by mode:
 *   - structural: attributes as UML writes them (`status : OrderStatus`,
 *     `notes : String [0..1]`).
 *   - logical: how each is mapped (@Id / @GeneratedValue, @Enumerated,
 *     @Embedded, @Lob, @Version) and its type in code.
 *   - physical: columns (`persistence::Column`) with PK / FK / unique flags, and
 *     the table's constraints.
 *
 * Pure functions — unit-tested in isolation and consumed by CytoscapeInfoPanel.
 */
import type { UmlProperty } from '../../types/uml';
import { tagFlag, tagText, typeText, type TableConstraint } from '../../utils/umlElement';
import type { DetailMode } from './CytoscapeGraph.types';

export interface StructuralAttrRow {
  name: string;
  type: string;
  primaryKey: boolean;
}

export interface LogicalAttrRow {
  name: string;
  javaType: string;
  /** ORM annotations: @Id, @GeneratedValue: UUID, @Enumerated: STRING, … */
  facts: string[];
}

export interface PhysicalColumnRow {
  name: string;
  dbType: string;
  /** PK / FK / UQ flags. */
  flags: string[];
}

export interface ConstraintRow {
  kind: TableConstraint['kind'];
  label: string;
}

export type NodeInfo =
  | { mode: 'structural'; attributes: StructuralAttrRow[] }
  | { mode: 'logical'; attributes: LogicalAttrRow[] }
  | { mode: 'physical'; columns: PhysicalColumnRow[]; constraints: ConstraintRow[] };

const COLUMN = 'persistence::Column';
const MAPPED = 'persistence::MappedProperty';

/** Physical column name: the one stated, else the attribute name. */
export const columnName = (attr: UmlProperty): string => tagText(attr, COLUMN, 'name') ?? attr.name ?? '';

/** Whether the attribute holds a part, stored in the owner's own table. */
const isEmbedded = (attr: UmlProperty): boolean => attr.aggregation === 'composite' && attr.type?.metaclass !== 'PrimitiveType';

/** ORM facts for one attribute in the logical view. */
export function logicalAttrFacts(attr: UmlProperty): LogicalAttrRow {
  const text = (name: string) => tagText(attr, MAPPED, name);
  const generated = text('generatedValue');
  const withValue = (label: string, value: string | undefined) => (value ? [`${label}: ${value}`] : []);
  const flag = (label: string, name: string) => (tagFlag(attr, MAPPED, name) ? [label] : []);
  return {
    name: attr.name ?? '',
    javaType: text('javaType') ?? text('enumType') ?? (attr.type?.metaclass === 'PrimitiveType' ? '' : attr.type?.name ?? ''),
    facts: [
      ...(attr.isID ? ['@Id'] : []),
      ...withValue('@GeneratedValue', generated === 'NONE' ? undefined : generated),
      ...withValue('@Enumerated', text('enumerated')),
      ...(isEmbedded(attr) ? ['@Embedded'] : []),
      ...flag('@ElementCollection', 'elementCollection'),
      ...flag('@Lob', 'lob'),
      ...flag('@Version', 'version'),
      ...flag('@Transient', 'transient'),
      ...withValue('@Temporal', text('temporal')),
    ],
  };
}

/** Column facts (name / dbType / PK-FK-UQ flags) for one attribute in physical view. */
export function physicalColumn(attr: UmlProperty, fkColumns: Set<string>, uniqueColumns: Set<string>): PhysicalColumnRow {
  const name = columnName(attr);
  return {
    name,
    dbType: tagText(attr, COLUMN, 'type') ?? '',
    flags: [
      ...(attr.isID ? ['PK'] : []),
      ...(tagFlag(attr, COLUMN, 'isForeignKey') || fkColumns.has(name) ? ['FK'] : []),
      ...(tagFlag(attr, COLUMN, 'unique') || uniqueColumns.has(name) ? ['UQ'] : []),
    ],
  };
}

/** Human summary line for a physical constraint. */
export function constraintRow(c: TableConstraint): ConstraintRow {
  const columns = c.columns.join(', ');
  const label = c.kind === 'foreignKey' ? `${columns} → ${c.table ?? '?'}(${c.referencedColumns.join(', ')})`
    : c.kind === 'check' ? c.expression ?? c.name ?? 'check'
      : columns || c.name || c.kind; // unique / index
  return { kind: c.kind, label };
}

/** `parts`: attributes of the embeddable classes on the canvas, by id. An attribute holding one gives its columns. */
export function buildNodeInfo(
  viewMode: DetailMode | undefined,
  attributes: UmlProperty[] = [],
  constraints: TableConstraint[] = [],
  parts: Map<string, UmlProperty[]> = new Map(),
): NodeInfo {
  if (viewMode === 'logical') return { mode: 'logical', attributes: attributes.map(logicalAttrFacts) };
  if (viewMode === 'physical') {
    const columnsOf = (kind: TableConstraint['kind']) => new Set(constraints.filter((c) => c.kind === kind).flatMap((c) => c.columns));
    const fkColumns = columnsOf('foreignKey');
    const uniqueColumns = columnsOf('unique');
    return {
      mode: 'physical',
      columns: attributes.flatMap((a) => {
        const fields = isEmbedded(a) ? parts.get(a.type?.id ?? '') : undefined;
        if (!fields) return physicalColumn(a, fkColumns, uniqueColumns);
        // Prefixed by the attribute, so shipping and billing addresses stay apart.
        return fields.map((f) => ({ ...physicalColumn({ ...f, isID: false }, new Set(), new Set()), name: `${a.name}.${columnName(f)}` }));
      }),
      constraints: constraints.map(constraintRow),
    };
  }
  return { mode: 'structural', attributes: attributes.map((a) => ({ name: a.name ?? '', type: typeText(a), primaryKey: !!a.isID })) };
}
