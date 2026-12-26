import { expect, it } from 'vitest';
import type { Package } from '../../types';
import { flatPackages } from '../packages';

it('lists the packages at every level under their full path', () => {
  const pkg = (name: string, subPackages: Package[] = []) => ({ id: name, name, entities: [], subPackages }) as unknown as Package;
  expect(flatPackages([pkg('sales', [pkg('billing', [pkg('tax')])]), pkg('users')]).map((p) => p.name)).toEqual(['sales', 'sales/billing', 'sales/billing/tax', 'users']);
  expect(flatPackages(undefined)).toEqual([]);
});
