/**
 * What a case holds: from its root classes, the parts they are made of, and
 * what the user added. Whatever else they are linked to comes along as well,
 * marked as outside, so that it can be added.
 */
import type { CaseNode } from '../models/EntitySchema.js';
import { aClassifier, type Named } from './names.js';
import type { ModelReader } from './reader.js';
import type { UmlClassifier } from './types.js';

export type CaseRelation = 'composition' | 'aggregation' | 'association' | 'generalization' | 'realization';

/** A way from one class to another. */
interface Link {
  /** The same in both directions. */
  id: string;
  to: string;
  relation: CaseRelation;
  /** The class it comes from owns the other one. */
  isPart: boolean;
  name?: string;
  multiplicity?: string;
  /** Of the end it comes from. */
  fromMultiplicity?: string;
}

export interface ScopeNode {
  id: string;
  path: string;
  depth: number;
  link?: Link;
  /**
   * - `in`: part of the case, `added` when the user asked for it;
   * - `out`: linked to it, and can be added;
   * - `elsewhere`: in the case already, at `at`;
   * - `too-deep`: would be in, but for the depth limit of the case.
   */
  is: 'in' | 'out' | 'elsewhere' | 'too-deep';
  added?: boolean;
  at?: string;
}

export interface CaseScope {
  nodes: ScopeNode[];
  /** Paths the user said something about that lead nowhere any more, such as after a class was renamed. */
  lost: string[];
}

export function scopeOf(reader: ModelReader, roots: string[], said: CaseNode[] = [], maxDepth = 10): CaseScope {
  const classes = new Map(reader.classifiers.map((c) => [c.element.id!, c]));
  const links = linksOf(reader);
  const saidAt = new Map(said.map((n) => [n.path, n]));
  const idAt = new Map<string, string>();
  const nodes: ScopeNode[] = [];
  /** Where each class of the case is. */
  const inside = new Map<string, string>();
  /** Each link is shown once, at the first of its ends that is reached. */
  const shown = new Set<string>();

  /** Paths are made of names. Of two neighbours with the same one, the second gets its package too. */
  const pathOf = (id: string, parent?: string): string => {
    const { element, package: pkg } = classes.get(id)!;
    const path = (name: string) => (parent === undefined ? name : `${parent}/${name}`);
    const usual = path(element.name);
    const own = (idAt.get(usual) ?? id) === id ? usual : path(`${pkg.replace(/\//g, '.')}::${element.name}`);
    idAt.set(own, id);
    return own;
  };

  // Breadth first, so that a class is as close to a root as it can be.
  const queue: ScopeNode[] = [...new Set(roots)].filter((id) => classes.has(id)).map((id) => ({ id, path: pathOf(id), depth: 0, is: 'in' }));
  // A root stays one, whatever leads to it.
  const rootPaths = new Map(queue.map((n) => [n.id, n.path]));
  for (let node = queue.shift(); node; node = queue.shift()) {
    if (saidAt.get(node.path)?.exclude) continue;
    if (inside.has(node.id)) {
      nodes.push({ ...node, is: 'elsewhere' });
      continue;
    }
    nodes.push(node);
    inside.set(node.id, node.path);
    if (saidAt.get(node.path)?.traverse === false) continue;

    for (const link of merged(links.get(node.id) ?? [], shown)) {
      if (link.to === node.id || !classes.has(link.to)) continue;
      const path = pathOf(link.to, node.path);
      const here = saidAt.get(path);
      if (here?.exclude) continue;
      const next: ScopeNode = { id: link.to, path, depth: node.depth + 1, link, is: 'out' };
      const enters = here?.traverse ?? link.isPart;
      if (inside.has(link.to) || rootPaths.has(link.to)) nodes.push({ ...next, is: 'elsewhere' });
      else if (!enters) nodes.push(next);
      // What the user adds is in, however far.
      else if (!here?.traverse && next.depth > maxDepth) nodes.push({ ...next, is: 'too-deep' });
      else queue.push({ ...next, is: 'in', ...(!link.isPart && { added: true }) });
    }
  }

  const attributes = (path: string): boolean => {
    const owner = classes.get(idAt.get(path.slice(0, path.lastIndexOf('/'))) ?? '')?.element;
    return !!owner?.ownedAttributes?.some((a) => a.name === path.slice(path.lastIndexOf('/') + 1));
  };
  return {
    nodes: nodes.map((n) => {
      const at = inside.get(n.id);
      return n.is === 'in' || at === undefined ? n : { ...n, is: 'elsewhere', at };
    }),
    // Below what is hidden or left out, nobody looked.
    lost: said.map((n) => n.path).filter((path) => !idAt.has(path) && !attributes(path)
      && !said.some((n) => (n.exclude || n.traverse === false) && idAt.has(n.path) && path.startsWith(`${n.path}/`))),
  };
}

/** One link for each class: that to a part if there is one, with the names of all those like it. */
function merged(links: Link[], shown: Set<string>): Link[] {
  const byClass = new Map<string, Link[]>();
  for (const l of links) {
    if (shown.has(l.id)) continue;
    byClass.set(l.to, [...(byClass.get(l.to) ?? []), l]);
  }
  return [...byClass.values()].map((all) => {
    all.forEach((l) => shown.add(l.id));
    const best = all.find((l) => l.isPart) ?? all.find((l) => l.name) ?? all[0];
    const alike = all.filter((l) => l.isPart === best.isPart && l.name);
    return { ...best, ...(alike.length > 1 && { name: [...new Set(alike.map((l) => l.name))].join(', ') }) };
  });
}

function linksOf(reader: ModelReader): Map<string, Link[]> {
  const found = new Map<string, Link[]>();
  const add = (from: string | undefined, link: Link) => { if (from) found.set(from, [...(found.get(from) ?? []), link]); };
  const classAt = (ref: string | undefined, scope: string): Named | undefined => {
    const n = ref === undefined ? undefined : reader.index.resolve(ref, scope, aClassifier);
    // A nested class is shown with the class it is in.
    return n && !n.primitive && n.metaclass !== 'Enumeration' && (!n.owner || n.owner.metaclass === 'Package') ? n : undefined;
  };

  for (const { element: a, scope } of reader.associations) {
    const ids = a.memberEnds.map((end) => classAt(end.type, scope)?.element.id);
    a.memberEnds.forEach((end, i) => {
      const other = a.memberEnds[1 - i];
      if (!ids[i]) return;
      add(ids[1 - i], {
        id: a.id!, to: ids[i]!, name: end.name, multiplicity: end.multiplicity ?? '1', fromMultiplicity: other.multiplicity ?? '1',
        isPart: end.aggregation === 'composite', relation: kindOf(end.aggregation, other.aggregation),
      });
    });
  }
  for (const { element: c, scope } of reader.classifiers) {
    const upwards = (refs: UmlClassifier['generalizations'], relation: CaseRelation, up: string, down: string) => refs?.forEach((ref) => {
      const to = classAt(ref, scope)?.element.id;
      if (!to) return;
      const id = `${relation}:${c.id}:${to}`;
      add(c.id, { id, to, relation, isPart: false, name: up });
      add(to, { id, to: c.id!, relation, isPart: false, name: down });
    });
    c.ownedAttributes?.forEach((a) => {
      const to = classAt(a.type, `${scope}::${c.name}`)?.element;
      if (!to) return;
      const isPart = a.aggregation === 'composite' || (to as UmlClassifier).metaclass === 'DataType';
      add(c.id, { id: `attribute:${c.id}:${a.name}`, to: to.id!, relation: isPart ? 'composition' : kindOf(a.aggregation), isPart, name: a.name, multiplicity: a.multiplicity ?? '1' });
    });
    upwards(c.generalizations, 'generalization', 'specializes', 'specialized by');
    upwards(c.interfaceRealizations, 'realization', 'realizes', 'realized by');
  }
  return found;
}

function kindOf(...aggregations: Array<string | undefined>): CaseRelation {
  if (aggregations.includes('composite')) return 'composition';
  return aggregations.includes('shared') ? 'aggregation' : 'association';
}
