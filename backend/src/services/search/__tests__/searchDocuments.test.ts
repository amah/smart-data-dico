/**
 * searchDocuments — flattening of the UML model into SearchDoc[] (#search-index).
 */
import { documentationToSearchDocs, KIND_TIER, modelToSearchDocs, type SearchKind } from '../searchDocuments.js';
import { readerOf, SHOP } from './shopModel.js';

describe('modelToSearchDocs', () => {
  const docs = modelToSearchDocs(readerOf(SHOP));
  const named = (kind: SearchKind, name: string) => docs.find((d) => d.kind === kind && d.name === name);
  const ORDER = '/packages/ordering/entities/Order';

  it('has a document for every kind of element', () => {
    const expected: Array<[SearchKind, string, string]> = [
      ['package', 'ordering', '/packages/ordering'],
      ['package', 'ordering/archive', '/packages/ordering/archive'],
      ['entity', 'Order', ORDER],
      ['entity', 'ArchivedOrder', '/packages/ordering/archive/entities/ArchivedOrder'],
      ['attribute', 'orderTotal', ORDER],
      ['type', 'OrderStatus', ORDER],
      ['literal', 'SHIPPED', ORDER],
      ['operation', 'cancelOrder', `${ORDER}?tab=actions`],
      ['signal', 'order.shipped', `${ORDER}?tab=events`],
      ['state-machine', 'fulfillment', `${ORDER}?tab=state-machines`],
      ['state', 'PACKED', `${ORDER}?tab=state-machines`],
      ['rule', 'TotalMatchesLines', `${ORDER}?tab=rules`],
      ['rule', 'YearEndFreeze', '/packages/ordering'],
      ['constraint', 'uq_order_number', ORDER],
      ['metadata', 'Secured.level', `${ORDER}?tab=metadata`],
      ['relationship', 'Order 1 — OrderItem 1..*', `${ORDER}?tab=relationships`],
      ['case', 'Checkout', '/cases/c1'],
      ['type', 'Currency', '/types'],
      ['literal', 'EUR', '/types'],
      ['stereotype', 'Aggregate Root', '/stereotypes'],
      ['stereotype', 'Secured', '/stereotypes'],
    ];
    expect(expected.map(([kind, name]) => [kind, name, named(kind, name)?.route])).toEqual(expected);
  });

  it('folds what describes an element into its keywords', () => {
    expect(named('entity', 'Order')!.keywords).toMatch(/aggregate-root secured approved/);
    // Type, column and inner words of an attribute.
    expect(named('attribute', 'orderTotal')!.keywords).toMatch(/Real.*tot_amt.*order total/);
    expect(named('attribute', 'status')!.keywords).toContain('OrderStatus');
    expect(named('relationship', 'Order 1 — OrderItem 1..*')!.keywords).toMatch(/lines OrderItem owner Order/);
    // The name it has in the earlier format still finds a tagged value.
    expect(named('metadata', 'Table.name')).toMatchObject({ description: 'orders_tbl', keywords: expect.stringContaining('physical.tableName') });
    expect(named('literal', 'SHIPPED')).toMatchObject({ description: 'Left the warehouse', entityName: 'Order' });
  });

  it('leaves out the initial pseudostate, which nobody named', () => {
    expect(docs.filter((d) => d.kind === 'state').map((d) => d.name)).toEqual(['PACKED']);
  });

  it('gives every doc a unique, stable id', () => {
    const ids = docs.map((d) => d.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(['entity:ordering:Order', 'attr:ordering:Order:orderTotal']));
  });

  it('gives one top-level package with those inside it', () => {
    const packages = new Set(modelToSearchDocs(readerOf(SHOP), 'ordering').map((d) => d.package));
    expect([...packages].sort()).toEqual(['ordering', 'ordering/archive']);
  });

  it('ranks entities above attributes above packages via KIND_TIER', () => {
    expect(KIND_TIER.entity).toBeLessThan(KIND_TIER.attribute);
    expect(KIND_TIER.attribute).toBeLessThan(KIND_TIER.package);
  });
});

describe('documentationToSearchDocs', () => {
  it('emits authored documents and derived chunks with provenance and facets', () => {
    const docs = documentationToSearchDocs([{
      uuid: 'doc-1', title: 'Cancellation policy', summary: 'When orders can be cancelled',
      content: 'Policy body', scope: 'package', packageName: 'orders', sourcePath: 'orders/documentation/cancel.md',
      status: 'approved', language: 'en', tags: ['policy'], concepts: ['Order'], related: [{ ref: 'entity:order' }],
    }], [{
      id: 'doc:doc-1#exceptions', documentUuid: 'doc-1', title: 'Exceptions',
      headingPath: ['Cancellation policy', 'Exceptions'], content: 'Fraud checks cannot be cancelled.',
      scope: 'package', packageName: 'orders', sourcePath: 'orders/documentation/cancel.md',
      tags: ['policy'], concepts: ['Order'], descriptors: ['fraud', 'exception'], relatedRefs: ['entity:order'],
    }]);
    expect(docs).toHaveLength(2);
    expect(docs[0]).toMatchObject({ kind: 'document', documentUuid: 'doc-1', scope: 'package', status: 'approved' });
    expect(docs[1]).toMatchObject({
      kind: 'documentation-chunk', chunkId: 'doc:doc-1#exceptions', documentUuid: 'doc-1',
      headingPath: 'Cancellation policy / Exceptions', sourcePath: 'orders/documentation/cancel.md',
    });
    expect(docs[1].facets).toEqual(expect.objectContaining({ relatedRef: ['entity:order'] }));
    expect(docs[1].facets).toEqual(expect.objectContaining({ descriptor: ['fraud', 'exception'] }));
    expect(docs[1].keywords).toContain('exception');
  });
});
