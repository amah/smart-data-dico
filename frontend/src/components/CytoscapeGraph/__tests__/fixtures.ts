import type { AppliedStereotypes, UmlClassifier, UmlProperty } from '../../../types/uml';
import { toNode, type DiagramEdge, type DiagramNode } from '../diagramModel';

/** A class whose id is its name. */
export const cls = (name: string, extra: Partial<UmlClassifier> = {}): DiagramNode =>
  toNode({ metaclass: 'Class', id: name, name, package: 'orders', ...extra });

export const attr = (name: string, extra: Partial<UmlProperty> = {}): UmlProperty =>
  ({ name, type: { name: 'String', metaclass: 'PrimitiveType' }, ...extra });

/** An attribute that holds a part, such as an address. */
export const part = (name: string, type: string): UmlProperty =>
  attr(name, { type: { name: type, id: type, metaclass: 'Class' }, aggregation: 'composite' });

export const edge = (source: string, target: string, extra: Partial<DiagramEdge> = {}): DiagramEdge =>
  ({ id: `${source}-${target}`, source, target, label: '', sourceEnd: {}, targetEnd: {}, ...extra });

export const persistence = (stereotype: string, tags: Record<string, unknown>): { appliedStereotypes: AppliedStereotypes } =>
  ({ appliedStereotypes: { [`persistence::${stereotype}`]: tags } });

export const table = (name: string) => persistence('Table', { name });
export const mapped = (tags: Record<string, unknown>) => persistence('MappedAssociation', tags);
export const foreignKey = (column: string, to: string) =>
  ({ name: `fk_${column}`, ...persistence('ForeignKey', { columns: [column], table: to, referencedColumns: ['id'] }) });
