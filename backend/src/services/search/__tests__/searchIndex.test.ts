/**
 * SearchIndex — FTS5 store over node:sqlite (#search-index). Runs against an
 * in-memory database so the ranking/filter/incremental contract is exercised
 * without touching disk. Skips gracefully if node:sqlite is unavailable.
 */
import { SearchIndex, toMatchQuery, searchIndexPathFor } from '../searchIndex.js';
import { documentationToSearchDocs, modelToSearchDocs } from '../searchDocuments.js';
import { readerOf, SHOP } from './shopModel.js';

const shop = modelToSearchDocs(readerOf(SHOP));

describe('toMatchQuery', () => {
  it('makes each token a prefix and ANDs them; strips metacharacters', () => {
    expect(toMatchQuery('Order')).toBe('order*');
    expect(toMatchQuery('order item')).toBe('order* item*');
    expect(toMatchQuery('  "ord(er)"  ')).toBe('ord* er*');
  });
  it('returns null for blank/symbol-only queries', () => {
    expect(toMatchQuery('')).toBeNull();
    expect(toMatchQuery('   ')).toBeNull();
    expect(toMatchQuery('***')).toBeNull();
  });
});

describe('searchIndexPathFor', () => {
  it('is deterministic per data dir and lands under the app storage dir', () => {
    const a = searchIndexPathFor('/tmp/projA');
    expect(a).toBe(searchIndexPathFor('/tmp/projA'));
    expect(a).not.toBe(searchIndexPathFor('/tmp/projB'));
    expect(a).toMatch(/storage\/search\/[0-9a-f]{16}\/index\.sqlite$/);
  });
});

describe('SearchIndex (in-memory)', () => {
  let idx: SearchIndex;

  beforeAll(async () => {
    idx = new SearchIndex(':memory:');
    await idx.open();
  });
  afterAll(() => idx?.close());

  const guard = () => idx.isReady();

  it('opens against node:sqlite', () => {
    if (!guard()) { console.warn('node:sqlite unavailable — skipping'); return; }
    expect(idx.isReady()).toBe(true);
  });

  it('indexes and finds entities, ranking the name match first', () => {
    if (!guard()) return;
    idx.rebuildFrom(shop);
    expect(idx.count()).toBeGreaterThan(0);
    const hits = idx.search('order');
    expect(hits.length).toBeGreaterThan(0);
    // The Order entity should outrank the OrderItem / attribute / package.
    expect(hits[0].kind).toBe('entity');
    expect(hits[0].name).toBe('Order');
    expect(hits[0].route).toBe('/packages/ordering/entities/Order');
  });

  it('finds an inner word of a camelCase identifier via split keywords', () => {
    if (!guard()) return;
    const hits = idx.search('total');
    expect(hits.some((h) => h.name === 'orderTotal')).toBe(true);
  });

  it('supports prefix matching', () => {
    if (!guard()) return;
    const hits = idx.search('prod');
    expect(hits.some((h) => h.name === 'Product')).toBe(true);
  });

  it('filters by kind and by package', () => {
    if (!guard()) return;
    const attrs = idx.search('order', { kinds: ['attribute'] });
    expect(attrs.every((h) => h.kind === 'attribute')).toBe(true);
    const inCatalog = idx.search('s', { package: 'catalog' });
    expect(inCatalog.every((h) => h.package === 'catalog')).toBe(true);
  });

  it('indexes documentation provenance and exact facets', () => {
    if (!guard()) return;
    idx.reindexDocumentation(documentationToSearchDocs([{
      uuid: 'policy-1', title: 'Cancellation policy', content: 'Cancellation fraud exception',
      scope: 'package', packageName: 'ordering', sourcePath: 'ordering/documentation/cancel.md',
      status: 'approved', language: 'en', tags: ['policy'], concepts: ['Order'],
    }], [{
      id: 'doc:policy-1#fraud', documentUuid: 'policy-1', title: 'Fraud exception',
      headingPath: ['Cancellation policy', 'Fraud'], content: 'Fraud orders cannot be cancelled.',
      scope: 'package', packageName: 'ordering', sourcePath: 'ordering/documentation/cancel.md',
      tags: ['policy'], concepts: ['Order'], descriptors: ['fraud-review'], relatedRefs: ['entity:u1'],
    }]));
    const hits = idx.search('fraud', { kinds: ['documentation-chunk'], tag: 'policy', relatedRef: 'entity:u1' });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ documentUuid: 'policy-1', chunkId: 'doc:policy-1#fraud', status: 'approved', sourcePath: 'ordering/documentation/cancel.md' });
    expect(idx.search('fraud', { tag: 'not-policy' })).toHaveLength(0);
    expect(idx.search('fraud', { descriptor: 'fraud-review' })).toHaveLength(1);
  });

  it('reindexes a single package incrementally without touching others', () => {
    if (!guard()) return;
    const renamed = { ...SHOP, 'ordering/package.uml.yaml': 'package: ordering\npackagedElements: [{ metaclass: Class, name: PurchaseOrder }]' };
    idx.reindexPackage('ordering', modelToSearchDocs(readerOf(renamed), 'ordering'));
    expect(idx.search('PurchaseOrder').some((h) => h.name === 'PurchaseOrder')).toBe(true);
    expect(idx.search('OrderItem').some((h) => h.name === 'OrderItem')).toBe(false); // gone
    expect(idx.search('Product').some((h) => h.name === 'Product')).toBe(true); // catalog untouched
  });

  it('removes a package entirely', () => {
    if (!guard()) return;
    idx.reindexPackage('catalog', []);
    expect(idx.search('Product')).toHaveLength(0);
  });

  it('reindexes and removes an entire nested package subtree', () => {
    if (!guard()) return;
    idx.rebuildFrom(shop);
    expect(idx.search('ArchivedOrder')[0]).toMatchObject({ package: 'ordering/archive' });

    const { 'ordering/archive/package.uml.yaml': _archive, ...rest } = SHOP;
    idx.reindexPackage('ordering', modelToSearchDocs(readerOf(rest), 'ordering'));
    expect(idx.search('ArchivedOrder')).toHaveLength(0);

    idx.rebuildFrom(shop);
    idx.reindexPackage('ordering', []);
    expect(idx.search('ArchivedOrder')).toHaveLength(0);
  });

  it('returns [] for a blank query', () => {
    if (!guard()) return;
    expect(idx.search('   ')).toHaveLength(0);
  });
});
