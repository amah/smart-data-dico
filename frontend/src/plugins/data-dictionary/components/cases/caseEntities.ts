import { useMemo } from 'react';
import { useAnswer } from '../../../../model/hooks';
import type { Package } from '../../../../types';

export interface FlatEntity {
  uuid: string;
  name: string;
  service: string;
}

/** Every entity a case can start from, with its outermost package. */
export function useCaseEntities(): { entities?: FlatEntity[]; hasFailed: boolean } {
  const { answer, refusal } = useAnswer('packages.all', []);
  const entities = useMemo(() => {
    if (!answer) return undefined;
    const flat: FlatEntity[] = [];
    const walk = (packages: Package[], root?: string) => packages.forEach((pkg) => {
      const service = root ?? pkg.name;
      pkg.entities?.forEach((e) => flat.push({ uuid: e.uuid, name: e.name, service }));
      if (pkg.subPackages) walk(pkg.subPackages, service);
    });
    walk(answer);
    return flat;
  }, [answer]);
  return { entities, hasFailed: !!refusal && !answer };
}
