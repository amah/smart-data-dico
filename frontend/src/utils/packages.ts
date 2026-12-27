import type { Package } from '../types';

/** Every package with those inside it, in one list. `name` is the full path, as in addresses and API calls. */
export function flatPackages(packages: Package[] = [], parent = ''): Package[] {
  return packages.flatMap((pkg) => {
    const name = parent ? `${parent}/${pkg.name}` : pkg.name;
    return [{ ...pkg, name }, ...flatPackages(pkg.subPackages, name)];
  });
}
