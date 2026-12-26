/** Reading the tree of changes between two versions: names for people, filters and sentences. */
import type { ChangeNode, ChangeStatus, PropertyChange } from '../types/changes';

export type OwnStatus = Exclude<ChangeStatus, 'unchanged'>;
export const STATUSES: OwnStatus[] = ['added', 'removed', 'changed', 'moved'];
export const STATUS_LABEL: Record<OwnStatus, string> = { added: 'Added', removed: 'Removed', changed: 'Changed', moved: 'Moved' };
export const STATUS_SIGN: Record<OwnStatus, string> = { added: '+', removed: '−', changed: '~', moved: '⇄' };

const KINDS: Record<string, string> = {
  Model: 'project', Package: 'package', Class: 'class', Interface: 'interface', DataType: 'data type', Enumeration: 'enumeration', Signal: 'event',
  Association: 'association', View: 'case', Property: 'attribute', End: 'association end', EnumerationLiteral: 'value', Operation: 'operation', Parameter: 'parameter',
  StateMachine: 'state machine', State: 'state', FinalState: 'final state', Pseudostate: 'start', Transition: 'transition', Constraint: 'rule', Comment: 'comment',
  Profile: 'profile', Stereotype: 'stereotype', UseCase: 'use case', CommunicationPath: 'connection',
};
/** UML's name for a kind of element, in the words the app uses. */
export const kindOf = (node: ChangeNode, parent?: ChangeNode): string => {
  const key = filterKind(node, parent);
  return KINDS[key] ?? words(key);
};

const PROPERTIES: Record<string, string> = {
  isID: 'identifier', isAbstract: 'abstract', isQuery: 'only reads', generalizations: 'extends', interfaceRealizations: 'implements', defaultValue: 'default value',
  method: 'activity', specification: 'rule', constrainedElements: 'applies to', elementImports: 'contains', effect: 'calls', body: 'text', metaclass: 'kind',
  profileApplications: 'built-in profiles', subjects: 'system', required: 'needs', provided: 'provides', realizations: 'implemented by', manifestations: 'contains', deployments: 'installed on it',
};
const words = (name: string): string => (/[\s_-]/.test(name) ? name : name.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase());
export const propertyLabel = ({ name }: Pick<PropertyChange, 'name'>): string => PROPERTIES[name] ?? words(name);
/** `validation::Text` → `Text`. */
export const shortName = (stereotype: string): string => stereotype.slice(stereotype.lastIndexOf(':') + 1);

/** Both values as people read them. Undefined when there is none. */
export function valuesOf({ name, before, after }: PropertyChange): { before?: string; after?: string } {
  const isFlag = [before, after].every((v) => v === undefined || v === 'true' || v === 'false');
  if (isFlag) return { before: before === 'true' ? 'yes' : 'no', after: after === 'true' ? 'yes' : 'no' };
  const text = (v: string | undefined) => (v !== undefined && name === 'stereotype' ? `«${shortName(v)}»` : v);
  return { before: text(before), after: text(after) };
}

/** One line for a change, where there is no room for the tree. */
export function sentencesOf(nodes: ChangeNode[]): Array<{ key: string; text: string; package: string; breaking: boolean }> {
  const result: ReturnType<typeof sentencesOf> = [];
  const visit = (node: ChangeNode, path: ChangeNode[]) => {
    const inside = path.filter((p) => p.metaclass !== 'Package' && p.metaclass !== 'Model');
    const name = [...inside, node].map((n) => n.name).join('.');
    const what = `${kindOf(node, path[path.length - 1])} ${name}`;
    const add = (text: string) => result.push({ key: node.key, text, package: path[0]?.name ?? node.name, breaking: isBreaking(node) });
    if (node.status === 'added' || node.status === 'removed') return void add(`${STATUS_LABEL[node.status]} ${what}`);
    if (node.status === 'moved') add(`Moved ${what} from ${node.properties[0]?.before}`);
    else if (node.status === 'changed') {
      if (node.oldName) add(`Renamed ${kindOf(node, path[path.length - 1])} ${[...inside.map((n) => n.name), node.oldName].join('.')} to ${node.name}`);
      const others = node.properties.filter((p) => !(node.oldName && p.name === 'name'));
      if (others.length > 0) add(`Changed ${what}: ${others.map(propertyLabel).join(', ')}`);
    }
    node.children.forEach((c) => visit(c, [...path, node]));
  };
  nodes.forEach((n) => visit(n, []));
  return result.sort((a, b) => Number(b.breaking) - Number(a.breaking));
}

export const isBreaking = (node: ChangeNode): boolean => !!node.breaking || node.properties.some((p) => !!p.breaking);
const isWhole = (node: ChangeNode): boolean => node.status === 'added' || node.status === 'removed';

export interface ChangeFilter {
  package?: string;
  status?: OwnStatus;
  /** A metaclass, or `End`. */
  kind?: string;
  text?: string;
  breaking?: boolean;
}

/** The changes a filter keeps, with what they are in. */
export function filterChanges(nodes: ChangeNode[], { package: only, status, kind, text = '', breaking }: ChangeFilter): ChangeNode[] {
  const needle = text.trim().toLowerCase();
  const isNamed = (n: ChangeNode): boolean => n.name.toLowerCase().includes(needle) || !!n.oldName?.toLowerCase().includes(needle);
  const isNamedInside = (n: ChangeNode): boolean => isNamed(n) || n.children.some(isNamedInside);
  const visit = (node: ChangeNode, parent: ChangeNode | undefined, named: boolean): ChangeNode[] => {
    const isFound = named || isNamed(node);
    const isWanted = node.status !== 'unchanged'
      && (!status || node.status === status)
      && (!kind || filterKind(node, parent) === kind)
      && (!breaking || isBreaking(node))
      && (isFound || (isWhole(node) && isNamedInside(node)));
    // What came or went with an element isn't a change of its own.
    if (isWhole(node)) return isWanted ? [node] : [];
    const children = node.children.flatMap((c) => visit(c, node, isFound));
    return isWanted || children.length > 0 ? [{ ...node, children }] : [];
  };
  return nodes.filter((n) => !only || n.name === only).flatMap((n) => visit(n, undefined, !needle));
}

const filterKind = (node: ChangeNode, parent?: ChangeNode): string => (node.metaclass === 'Property' && (parent?.metaclass === 'Association' || parent?.metaclass === 'CommunicationPath') ? 'End' : node.metaclass);

/** Kinds of element that changed, with their label, for the filter. */
export function kindsIn(nodes: ChangeNode[]): Array<{ value: string; label: string }> {
  const found = new Map<string, string>();
  eachChange(nodes, (n, parent) => found.set(filterKind(n, parent), kindOf(n, parent)));
  return [...found].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}

/** Calls `visit` for each element that changed itself. */
export function eachChange(nodes: ChangeNode[], visit: (node: ChangeNode, parent?: ChangeNode) => void, parent?: ChangeNode): void {
  for (const n of nodes) {
    if (n.status !== 'unchanged') visit(n, parent);
    if (!isWhole(n)) eachChange(n.children, visit, n);
  }
}

export interface ChangeCounts extends Record<OwnStatus, number> { total: number; breaking: number }
export function countsOf(nodes: ChangeNode[]): ChangeCounts {
  const counts: ChangeCounts = { added: 0, removed: 0, changed: 0, moved: 0, total: 0, breaking: 0 };
  eachChange(nodes, (n) => {
    counts[n.status as OwnStatus]++;
    counts.total++;
    if (isBreaking(n)) counts.breaking++;
  });
  return counts;
}

/** The keys of the elements around one, from its package down, and its own. */
export function pathTo(nodes: ChangeNode[], key: string): ChangeNode[] {
  for (const n of nodes) {
    if (n.key === key) return [n];
    const below = pathTo(n.children, key);
    if (below.length > 0) return [n, ...below];
  }
  return [];
}

/** Lines that went, came or stayed, for a text of several lines. */
export function lineChanges(before: string, after: string): Array<{ sign: '+' | '−' | ''; text: string }> {
  const [a, b] = [before.split('\n'), after.split('\n')];
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  }
  const lines: ReturnType<typeof lineChanges> = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { lines.push({ sign: '', text: a[i++] }); j++; }
    else if (i < a.length && (j === b.length || common[i + 1][j] >= common[i][j + 1])) lines.push({ sign: '−', text: a[i++] });
    else lines.push({ sign: '+', text: b[j++] });
  }
  return lines;
}
