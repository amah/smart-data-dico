/**
 * searchIndex.test.ts — the top bar's search without a server index:
 * case-insensitive fuzzy matching, and entities before incidental matches.
 */
import { describe, it, expect } from 'vitest';
import type { SearchKind } from '../../kinds';
import { createSearchIndex, rankedSearch, type IndexRecord } from '../searchIndex';

const record = (kind: SearchKind, name: string, description = '', entityName = ''): IndexRecord =>
  ({ id: `${kind}:${name}`, kind, name, description, package: 'order-service', entityName, keywords: kind, route: '/packages/order-service' });

const records = [
  record('package', 'order-service', 'Ordering domain'),
  record('relationship', 'Order places Payment'),
  record('case', 'Ordering', 'Order lifecycle'),
  record('entity', 'Order', 'A customer order', 'Order'),
  record('attribute', 'orderNumber', 'Human ref', 'Order'),
  record('attribute', 'total', 'Order total', 'Order'),
  record('stereotype', 'Aggregate Root'),
];

describe('rankedSearch', () => {
  const fuse = createSearchIndex(records);

  it('is case-insensitive — uppercase, lowercase and mixed all find Order', () => {
    for (const q of ['ORDER', 'order', 'OrDeR']) {
      const top = rankedSearch(fuse, q)[0];
      expect(top?.kind).toBe('entity');
      expect(top?.name).toBe('Order');
    }
  });

  it('ranks the entity above same-text relationship/case matches', () => {
    const top = rankedSearch(fuse, 'order');
    const entityIdx = top.findIndex((r) => r.kind === 'entity');
    const relIdx = top.findIndex((r) => r.kind === 'relationship');
    expect(entityIdx).toBeGreaterThanOrEqual(0);
    if (relIdx >= 0) expect(entityIdx).toBeLessThan(relIdx);
  });

  it('matches attributes fuzzily and tolerates a typo', () => {
    const names = rankedSearch(fuse, 'ordernumbr').map((r) => r.name); // missing "e"
    expect(names).toContain('orderNumber');
  });

  it('returns nothing for an empty query and respects the limit', () => {
    expect(rankedSearch(fuse, '   ')).toHaveLength(0);
    expect(rankedSearch(fuse, 'o', 2).length).toBeLessThanOrEqual(2);
  });
});
