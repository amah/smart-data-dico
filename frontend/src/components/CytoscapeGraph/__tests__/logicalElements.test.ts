/** The ORM view: class names, badges and annotated associations (#184). */
import { describe, expect, it } from 'vitest';
import { buildLogicalElements, logicalBadges, logicalClassName, logicalEdgeAnnotation } from '../logicalElements';
import { attr, cls, edge, mapped, persistence } from './fixtures';

const ORDER = cls('Order', { ownedAttributes: [attr('id', { isID: true })], ...persistence('MappedClass', { className: 'OrderEntity', package: 'com.eshop.order' }) });
const ADDRESS = cls('Address', persistence('MappedClass', { embeddable: true }));
const BASE = cls('BaseEntity', persistence('MappedClass', { mappedSuperclass: 'true' }));
const ITEMS = edge('Order', 'OrderItem', {
  sourceEnd: { name: 'order', multiplicity: '1' }, targetEnd: { name: 'items', multiplicity: '*' },
  ...mapped({ fetch: 'LAZY', cascade: ['ALL'], orphanRemoval: true, mappedBy: 'order' }),
});
const ANNOTATION = 'LAZY · cascade: ALL · orphanRemoval';

describe('nodes', () => {
  it('are named as in code, and keep the entity name for navigation', () => {
    const [n] = buildLogicalElements([ORDER], []);
    expect(n.data).toMatchObject({ label: 'Order', displayLabel: 'OrderEntity', attrCount: 1, pkCount: 1, viewMode: 'logical' });
    expect(logicalClassName(ADDRESS)).toBe('Address');
  });

  it('say how the class is mapped, as UML keywords', () => {
    expect(logicalBadges(ADDRESS)).toEqual(['embeddable']);
    expect(logicalBadges(BASE)).toEqual(['mapped-super-class']);
    expect(buildLogicalElements([ADDRESS], [])[0].data.displayLabel).toBe('«embeddable»\nAddress');
  });
});

describe('associations', () => {
  it('are annotated with fetch, cascade and orphanRemoval', () => {
    expect(buildLogicalElements([], [ITEMS])[0].data).toMatchObject({
      edgeKind: 'association', label: ANNOTATION, sourceEndLabel: 'order 1', targetEndLabel: 'items *',
      edgeType: 'composition', sourceArrow: 'diamond', targetArrow: 'none',
    });
    expect(logicalEdgeAnnotation(mapped({ fetch: 'EAGER' }))).toBe('EAGER');
    expect(logicalEdgeAnnotation({})).toBe('');
  });

  it('keep their decoration when the annotation is hidden', () => {
    expect(buildLogicalElements([], [ITEMS], undefined, { showAnnotations: false })[0].data).toMatchObject({ label: '', edgeType: 'composition' });
  });

  it('are one edge for a pair recorded from both sides', () => {
    expect(buildLogicalElements([], [ITEMS, edge('OrderItem', 'Order')])).toHaveLength(1);
  });
});
