import { describe, expect, it } from 'vitest';
import type { PackageOverview } from '../../../types/uml';
import { packageGraph } from '../packageGraph';

const pkg = (path: string, names: string[] = []) => ({ path, description: `About ${path}`, classifiers: names.map((name) => ({ name })), cases: [] });
const uses = (from: string, to: string, count = 1) => ({ from, to, count, uses: [{ kind: 'type' as const, from: 'A', to: 'B' }] });

describe('packageGraph', () => {
  it('counts what is inside a package as its own', () => {
    const overview: PackageOverview = {
      packages: [pkg('sales/returns', ['Return']), pkg('sales', ['Order', 'Line']), pkg('users')],
      dependencies: [uses('sales', 'users', 2), uses('sales/returns', 'users'), uses('sales/returns', 'sales'), uses('users', 'sales/returns')],
    };
    const { packages, dependencies } = packageGraph(overview);
    expect(packages).toEqual([
      { name: 'sales', description: 'About sales', classifierCount: 3, caseCount: 0, inside: ['sales/returns'] },
      { name: 'users', description: 'About users', classifierCount: 0, caseCount: 0, inside: [] },
    ]);
    expect(dependencies.map((d) => [d.from, d.to, d.count, d.uses.length])).toEqual([['sales', 'users', 3, 2], ['users', 'sales', 1, 1]]);
    // The overview is shared, so it stays as it was.
    expect(overview.dependencies[0].uses).toHaveLength(1);
  });
});
