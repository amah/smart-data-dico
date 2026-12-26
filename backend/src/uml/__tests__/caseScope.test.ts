import type { CaseNode } from '../../models/EntitySchema.js';
import { scopeOf } from '../caseScope.js';
import { ModelReader } from '../reader.js';
import type { PackagedElement } from '../types.js';

const cls = (name: string, more: object = {}) => ({ metaclass: 'Class', id: name, name, ...more } as PackagedElement);
let n = 0;
/** `from.name -> to`: the end that leads to `to`, composite when `from` owns it. */
const link = (from: string, name: string, to: string, composite = false) => ({
  metaclass: 'Association', id: `l${n++}`,
  memberEnds: [{ name, type: to, multiplicity: '*', ...(composite && { aggregation: 'composite' }) }, { name: from.toLowerCase(), type: from }],
} as PackagedElement);
const show = (elements: PackagedElement[], roots: string[], said: CaseNode[] = [], maxDepth?: number, more: PackagedElement[] = []) => {
  const packages = [{ id: 'p', path: 'sales', packagedElements: elements }, { id: 'q', path: 'stock', packagedElements: more }];
  const { nodes, lost } = scopeOf(new ModelReader({ name: 'm', profileApplications: [], packagedElements: [], profiles: [], settings: {}, packages }), roots, said, maxDepth);
  return { rows: nodes.map((x) => `${x.path} ${x.is}${x.added ? ' added' : ''}${x.at ? ` ${x.at}` : ''}`), nodes, lost };
};

const ORDER = [cls('Order'), cls('Line'), cls('User'), cls('Product'), link('Order', 'lines', 'Line', true), link('Order', 'user', 'User'), link('Line', 'product', 'Product'), link('User', 'viewed', 'Product')];

describe('what a case holds', () => {
  it('has the parts of its roots, and shows what else they are linked to', () => {
    expect(show(ORDER, ['Order']).rows).toEqual(['Order in', 'Order/User out', 'Order/Line in', 'Order/Line/Product out']);
  });

  it('goes further where the user says so, and less far', () => {
    expect(show(ORDER, ['Order'], [{ path: 'Order/User', traverse: true }]).rows).toEqual([
      'Order in', 'Order/Line in', 'Order/Line/Product out', 'Order/User in added', 'Order/User/Product out',
    ]);
    expect(show(ORDER, ['Order'], [{ path: 'Order/Line', traverse: false }]).rows).toEqual(['Order in', 'Order/Line out', 'Order/User out']);
    expect(show(ORDER, ['Order'], [{ path: 'Order/User', exclude: true }]).rows).not.toContain('Order/User out');
  });

  it('says where an entity is when more than one leads to it', () => {
    const { rows } = show(ORDER, ['Order'], [{ path: 'Order/User', traverse: true }, { path: 'Order/User/Product', traverse: true }]);
    expect(rows).toContain('Order/Line/Product elsewhere Order/User/Product');
    expect(rows).toContain('Order/User/Product in added');
    const both = show(ORDER, ['Order'], ['Order/User', 'Order/User/Product', 'Order/Line/Product'].map((path) => ({ path, traverse: true }))).rows;
    expect(both.filter((r) => r.includes('Product in'))).toHaveLength(1);
    expect(both.filter((r) => r.includes('Product elsewhere'))).toHaveLength(1);
  });

  it('keeps every root at the top', () => {
    expect(show(ORDER, ['Order', 'Line']).rows).toEqual(['Order in', 'Order/Line elsewhere Line', 'Order/User out', 'Line in', 'Line/Product out']);
  });

  it('counts attributes with a class or data type as parts, once for each class', () => {
    const { nodes } = show([
      cls('Order', { ownedAttributes: [{ name: 'ship', type: 'Address', aggregation: 'composite' }, { name: 'bill', type: 'Address', aggregation: 'composite' }, { name: 'total', type: 'Money' }, { name: 'state', type: 'Status' }, { name: 'seller', type: 'User' }] }),
      cls('Address'), cls('User'), { metaclass: 'DataType', id: 'Money', name: 'Money' }, { metaclass: 'Enumeration', id: 'Status', name: 'Status' },
    ], ['Order']);
    expect(nodes.map((x) => [x.path, x.is, x.link?.name])).toEqual([['Order', 'in', undefined], ['Order/User', 'out', 'seller'], ['Order/Address', 'in', 'ship, bill'], ['Order/Money', 'in', 'total']]);
  });

  it('offers what a class specializes, and what specializes it', () => {
    const { nodes } = show([cls('Party'), cls('User', { generalizations: ['Party'] }), cls('Admin', { generalizations: ['User'] })], ['User']);
    expect(nodes.map((x) => [x.path, x.is, x.link?.name])).toEqual([['User', 'in', undefined], ['User/Party', 'out', 'specializes'], ['User/Admin', 'out', 'specialized by']]);
  });

  it('says what the depth limit leaves out', () => {
    const model = [cls('A'), cls('B'), cls('C'), link('A', 'b', 'B', true), link('B', 'c', 'C', true)];
    expect(show(model, ['A'], [], 1).rows).toEqual(['A in', 'A/B in', 'A/B/C too-deep']);
    expect(show(model, ['A'], [{ path: 'A/B/C', traverse: true }], 1).rows).toContain('A/B/C in');
  });

  it('does not go round in circles', () => {
    expect(show([cls('A'), cls('B'), cls('C'), link('A', 'b', 'B', true), link('B', 'c', 'C', true), link('C', 'a', 'A', true), link('A', 'next', 'A', true)], ['A']).rows)
      .toEqual(['A in', 'A/C elsewhere A/B/C', 'A/B in', 'A/B/C in']);
  });

  it('tells apart neighbours with the same name', () => {
    const { rows } = show([cls('A'), cls('Item'), link('A', 'x', 'Item'), link('A', 'y', 'stock::Item')], ['A'], [], undefined, [cls('Item', { id: 'other' })]);
    expect(rows).toEqual(['A in', 'A/Item out', 'A/stock::Item out']);
  });

  it('reports paths that lead nowhere, but not those of attributes', () => {
    const { lost } = show([cls('A', { ownedAttributes: [{ name: 'total', type: 'Integer' }] })], ['A'], [{ path: 'A/total', metadata: [] }, { path: 'A/Gone', traverse: true }]);
    expect(lost).toEqual(['A/Gone']);
  });
});
