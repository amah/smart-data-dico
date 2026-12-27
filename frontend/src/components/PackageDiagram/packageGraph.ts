/** The outermost packages and the dependencies between them, for the package diagram. */
import type { PackageDependency, PackageOverview } from '../../types/uml';

export interface PackageNode {
  name: string;
  description?: string;
  /** Including those of the packages inside it. */
  classifierCount: number;
  caseCount: number;
  /** Paths of the packages inside it. */
  inside: string[];
}

export interface PackageGraph {
  packages: PackageNode[];
  /** Between outermost packages: what is inside one counts as its own. */
  dependencies: PackageDependency[];
}

const outermost = (path: string) => path.split('/')[0];

export function packageGraph({ packages, dependencies }: PackageOverview): PackageGraph {
  const nodes = new Map<string, PackageNode>();
  for (const p of [...packages].sort((a, b) => a.path.localeCompare(b.path))) {
    const name = outermost(p.path);
    const node = nodes.get(name) ?? { name, classifierCount: 0, caseCount: 0, inside: [] };
    nodes.set(name, node);
    if (p.path === name) node.description = p.description;
    else node.inside.push(p.path);
    node.classifierCount += p.classifiers.length;
    node.caseCount += p.cases.length;
  }

  const between = new Map<string, PackageDependency>();
  for (const d of dependencies) {
    const [from, to] = [outermost(d.from), outermost(d.to)];
    if (from === to) continue;
    const key = JSON.stringify([from, to]);
    const known = between.get(key);
    if (known) {
      known.count += d.count;
      known.uses.push(...d.uses);
    } else {
      between.set(key, { from, to, count: d.count, uses: [...d.uses] });
    }
  }
  return { packages: [...nodes.values()], dependencies: [...between.values()] };
}

export const countOf = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const entitiesOf = (node: PackageNode): string => countOf(node.classifierCount, 'entity', 'entities');
