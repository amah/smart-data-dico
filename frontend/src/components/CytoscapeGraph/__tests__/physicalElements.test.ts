/** The table view (#186): tables, foreign keys and join tables. */
import { describe, expect, it } from 'vitest';
import { buildFkEdges, buildJoinTables, buildPhysicalElements, buildTableIndex, physicalTableName } from '../physicalElements';
import { cls, edge, foreignKey, mapped, persistence, table } from './fixtures';

const unique = { name: 'uq_order_no', ...persistence('UniqueKey', { columns: ['order_number'] }) };
const ORDER = cls('Order', { ...table('orders'), ownedRules: [unique, foreignKey('user_id', 'users'), { name: 'a business rule' }] });
const USER = cls('User', table('users'));

describe('tables', () => {
  it('show the table name, and keep the entity name for navigation', () => {
    const [n] = buildPhysicalElements([ORDER, USER], []);
    expect(n.data).toMatchObject({ label: 'Order', displayLabel: '«table»\norders', viewMode: 'physical' });
    expect(n.data.constraints.map((c: { kind: string }) => c.kind)).toEqual(['unique', 'foreignKey']);
    expect(physicalTableName(cls('Widget'))).toBe('Widget');
  });

  it('leave out embeddable classes, which have no table', () => {
    const address = cls('Address', persistence('MappedClass', { embeddable: true }));
    const ids = buildPhysicalElements([ORDER, USER, address], []).filter((e) => e.group === 'nodes').map((e) => e.data.id);
    expect(ids).toEqual(['Order', 'User']);
  });
});

describe('foreign keys', () => {
  it('lead to the table they name, labelled with their columns', () => {
    const edges = buildFkEdges([ORDER, USER], buildTableIndex([ORDER, USER]));
    expect(edges).toHaveLength(1);
    expect(edges[0].data).toMatchObject({ edgeKind: 'fk', source: 'Order', target: 'User', label: 'user_id → id' });
  });

  it('are left out when that table is not on the canvas', () => {
    expect(buildFkEdges([ORDER], buildTableIndex([ORDER]))).toHaveLength(0);
  });
});

describe('join tables', () => {
  const nodes = [cls('Product'), cls('Category')];

  it('stand between the two sides, with a foreign key to each', () => {
    const els = buildJoinTables([edge('Product', 'Category', mapped({ joinTable: 'product_category', joinColumns: 'product_id', inverseJoinColumns: 'category_id' }))], nodes);
    expect(els.find((e) => e.group === 'nodes')!.data).toMatchObject({ type: 'jointable', displayLabel: 'product_category' });
    const fks = els.filter((e) => e.group === 'edges').map((e) => [e.data.edgeKind, e.data.target, e.data.label]);
    expect(fks).toEqual([['fk', 'Product', 'product_id'], ['fk', 'Category', 'category_id']]);
  });

  it('are not drawn for other associations', () => {
    expect(buildJoinTables([edge('Product', 'Category')], nodes)).toHaveLength(0);
  });
});
