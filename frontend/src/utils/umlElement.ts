/** Reads what the stereotypes of a UML element say about it. */
import type { UmlConstraint, UmlElement, UmlOperation, UmlProperty } from '../types/uml';

type Tagged = Pick<UmlElement, 'appliedStereotypes'> | undefined;

/** A tagged value, e.g. `tag(order, 'persistence::Table', 'name')`. */
export const tag = (element: Tagged, stereotype: string, name: string): unknown => element?.appliedStereotypes?.[stereotype]?.[name];

export function tagText(element: Tagged, stereotype: string, name: string): string | undefined {
  const value = tag(element, stereotype, name);
  return typeof value === 'object' || value === undefined ? undefined : String(value).trim() || undefined;
}

export function tagFlag(element: Tagged, stereotype: string, name: string): boolean {
  return String(tag(element, stereotype, name)) === 'true';
}

/** A list, or text with commas. */
export function tagList(element: Tagged, stereotype: string, name: string): string[] {
  const value = tag(element, stereotype, name);
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return items.map((x) => String(x).trim()).filter(Boolean);
}

/** A tagged value by its own name, whichever stereotype it belongs to. */
export const anyTag = (element: Tagged, name: string): unknown =>
  Object.values(element?.appliedStereotypes ?? {}).find((tags) => tags && name in tags)?.[name];

/** `String`, `OrderItem [1..*]`, `String [0..1]`. */
export function typeText({ type, multiplicity }: Pick<UmlProperty, 'type' | 'multiplicity'>): string {
  const many = multiplicity !== undefined && String(multiplicity) !== '1' ? `[${multiplicity}]` : '';
  return [type?.name, many].filter(Boolean).join(' ');
}

/** `cancel(reason: String): Boolean`. */
export function operationText({ name, ownedParameters = [] }: UmlOperation): string {
  const result = ownedParameters.find((p) => p.direction === 'return');
  const params = ownedParameters.filter((p) => p !== result).map((p) => [p.name, typeText(p)].filter(Boolean).join(': '));
  return `${name}(${params.join(', ')})${result ? `: ${typeText(result)}` : ''}`;
}

export type TableConstraint = {
  kind: 'foreignKey' | 'unique' | 'index' | 'check';
  name?: string;
  columns: string[];
  /** Foreign key: what it refers to. */
  table?: string;
  referencedColumns: string[];
  /** Check: its condition. */
  expression?: string;
};

const KINDS = { ForeignKey: 'foreignKey', UniqueKey: 'unique', Index: 'index', Check: 'check' } as const;

/** The constraints that are about the database table. */
export function tableConstraints(rules: UmlConstraint[] = []): TableConstraint[] {
  return rules.flatMap((r) => {
    const found = (Object.keys(KINDS) as Array<keyof typeof KINDS>).find((k) => r.appliedStereotypes?.[`persistence::${k}`]);
    if (!found) return [];
    const stereotype = `persistence::${found}`;
    return {
      kind: KINDS[found], name: r.name, columns: tagList(r, stereotype, 'columns'),
      table: tagText(r, stereotype, 'table'), referencedColumns: tagList(r, stereotype, 'referencedColumns'),
      expression: typeof r.specification === 'object' ? r.specification.body : r.specification,
    };
  });
}
