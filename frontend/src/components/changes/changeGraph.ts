/** The class diagram of what changed: only the classes, members and relations that did. */
import type { ChangeNode } from '../../types/changes';
import { kindOf, propertyLabel, STATUS_SIGN, valuesOf } from '../../utils/changeTree';

export interface ChangeBox {
  key: string;
  name: string;
  package: string;
  status: ChangeNode['status'];
  /** What stands between « and ». */
  keyword?: string;
  /** The members that changed, each with its sign. */
  rows: string[];
  /** Not changed: it is only there because a relation leads to it. */
  isContext?: boolean;
}
export interface ChangeLine { key: string; from: string; to: string; kind: 'association' | 'generalization' | 'realization'; status: ChangeNode['status']; label: string }
export interface ChangeGraph { boxes: ChangeBox[]; lines: ChangeLine[]; /** Changes that a class diagram can't show, such as those of cases. */ others: ChangeNode[] }

const CLASSIFIERS = new Set(['Class', 'Interface', 'DataType', 'Enumeration', 'Actor', 'UseCase', 'Component', 'Artifact', 'Node', 'Device', 'ExecutionEnvironment']);
const KEYWORDS: Record<string, string> = { Interface: 'interface', DataType: 'dataType', Enumeration: 'enumeration', Actor: 'actor', UseCase: 'use case', Component: 'component', Artifact: 'artifact', Node: 'node', Device: 'device', ExecutionEnvironment: 'executionEnvironment' };
const LINKS = new Set(['Association', 'CommunicationPath']);
const RELATIONS = { generalizations: 'generalization', interfaceRealizations: 'realization' } as const;

export function memberText(node: ChangeNode, parent?: ChangeNode): string {
  const sign = node.status === 'unchanged' ? STATUS_SIGN.changed : STATUS_SIGN[node.status];
  const kind = node.metaclass === 'Property' || node.metaclass === 'EnumerationLiteral' ? '' : `${kindOf(node, parent)} `;
  const type = node.properties.find((p) => p.name === 'type');
  if (node.status === 'added' || node.status === 'removed') {
    const t = type?.after ?? type?.before;
    return `${sign} ${kind}${node.name}${t ? `: ${t}` : ''}`;
  }
  const what = node.properties.filter((p) => p.name !== 'name').map((p) => {
    const { before, after } = valuesOf(p);
    const short = `${before ?? ''}${after ?? ''}`;
    return before && after && short.length <= 24 && !short.includes('\n') ? `${before} → ${after}` : propertyLabel(p);
  });
  return `${sign} ${kind}${node.oldName ? `${node.oldName} → ` : ''}${node.name}${what.length > 0 ? ` (${what.join(', ')})` : ''}`;
}

export function changeGraph(packages: ChangeNode[]): ChangeGraph {
  const boxes = new Map<string, ChangeBox>();
  const byId = new Map<string, string>();
  const lines: ChangeLine[] = [];
  const others: ChangeNode[] = [];

  for (const p of packages) {
    const rest: ChangeNode[] = [];
    for (const n of p.children) {
      if (LINKS.has(n.metaclass)) continue;
      if (p.metaclass !== 'Package' || !CLASSIFIERS.has(n.metaclass)) { rest.push(n); continue; }
      const own = n.status === 'added' || n.status === 'removed' ? [] : n.properties.filter((x) => !(x.name in RELATIONS) && x.name !== 'name');
      const rows = [...own.map((x) => `~ ${propertyLabel(x)}`), ...n.children.map((c) => memberText(c, n))];
      boxes.set(n.key, {
        key: n.key, name: n.oldName ? `${n.oldName} → ${n.name}` : n.name, package: p.name, keyword: KEYWORDS[n.metaclass], rows,
        // In a diagram, a class whose attribute changed has changed.
        status: n.status === 'unchanged' ? 'changed' : n.status,
      });
      if (n.id) byId.set(n.id, n.key);
      byId.set(`${p.name}/${n.name}`, n.key);
    }
    if (p.metaclass !== 'Package' || rest.length > 0 || p.properties.length > 0) others.push({ ...p, children: rest });
  }

  /** The box of a classifier; a plain one when it didn't change itself. */
  const boxOf = (end: { id?: string; name: string; package?: string }, home: string): string => {
    const at = end.package ?? home;
    const known = (end.id && byId.get(end.id)) ?? byId.get(`${at}/${end.name}`);
    if (known) return known;
    const key = `context ${end.id ?? `${at}/${end.name}`}`;
    if (!boxes.has(key)) boxes.set(key, { key, name: end.name, package: at, status: 'unchanged', rows: [], isContext: true });
    return key;
  };

  for (const p of packages) {
    for (const n of p.children) {
      if (LINKS.has(n.metaclass) && n.ends?.length === 2) {
        const isWhole = n.status === 'added' || n.status === 'removed';
        lines.push({
          key: n.key, from: boxOf(n.ends[0], p.name), to: boxOf(n.ends[1], p.name), kind: 'association', status: isWhole || n.status === 'moved' ? n.status : 'changed',
          label: isWhole ? STATUS_SIGN[n.status as 'added'] : n.children.map((c) => memberText(c, n)).join('\n') || STATUS_SIGN.changed,
        });
      }
      if (!boxes.has(n.key)) continue;
      for (const x of n.properties) {
        const kind = RELATIONS[x.name as keyof typeof RELATIONS];
        if (!kind) continue;
        const [before, after] = [x.before, x.after].map((v) => new Set(v?.split(', ')));
        for (const name of new Set([...before, ...after])) {
          const status = !before.has(name) ? 'added' : !after.has(name) ? 'removed' : undefined;
          // Only the name is known: a class of the same package first, then any that is drawn.
          const target = byId.get(`${p.name}/${name}`) ?? [...boxes.values()].find((b) => b.name === name)?.key ?? boxOf({ name }, p.name);
          if (status) lines.push({ key: `${n.key} ${kind} ${name}`, from: n.key, to: target, kind, status, label: STATUS_SIGN[status] });
        }
      }
    }
  }
  return { boxes: [...boxes.values()], lines, others: others.filter((o) => o.children.length > 0 || o.properties.length > 0) };
}
