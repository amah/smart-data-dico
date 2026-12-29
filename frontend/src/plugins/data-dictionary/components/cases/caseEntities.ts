import { model } from '../../../../model/access';
import type { Package } from '../../../../types';

export interface FlatEntity {
  uuid: string;
  name: string;
  service: string;
}

/** Every entity a case can start from, with its outermost package. */
export async function loadEntities(): Promise<FlatEntity[]> {
  const flat: FlatEntity[] = [];
  const walk = (packages: Package[], root?: string) => packages.forEach((pkg) => {
    const service = root ?? pkg.name;
    pkg.entities?.forEach((e) => flat.push({ uuid: e.uuid, name: e.name, service }));
    if (pkg.subPackages) walk(pkg.subPackages, service);
  });
  walk(await model().read('packages.all', []));
  return flat;
}
