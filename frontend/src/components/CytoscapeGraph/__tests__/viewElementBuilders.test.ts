/** Each view mode has its builder (#183); what they do is tested with each. */
import { expect, it } from 'vitest';
import type { ElementDefinition } from 'cytoscape';
import { buildViewElements, spreadParallelLabels } from '../viewElementBuilders';
import { VIEW_MODES } from '../viewMode';
import { attr, cls, edge } from './fixtures';

const NODES = [
  cls('Order', { description: 'A customer order', ownedAttributes: [attr('id', { isID: true }), attr('total', { type: { name: 'Decimal', metaclass: 'PrimitiveType' } })] }),
  cls('OrderItem', { ownedAttributes: [attr('qty')] }),
];
const EDGES = [edge('Order', 'OrderItem', { label: 'Order has items', sourceEnd: { name: 'order', multiplicity: '1' }, targetEnd: { name: 'items', multiplicity: '*' } })];
const PARENTS = { Order: 'pkg:orders', OrderItem: 'pkg:orders' };

it('draws the class model as before', () => {
  expect(buildViewElements('structural', NODES, EDGES, PARENTS)).toMatchSnapshot();
});

it.each(VIEW_MODES)('draws both entities in the %s view, in their package', (mode) => {
  const nodes = buildViewElements(mode, NODES, EDGES, PARENTS).filter((e) => e.group === 'nodes');
  expect(nodes.map((n) => [n.data.id, n.data.parent])).toEqual([['Order', 'pkg:orders'], ['OrderItem', 'pkg:orders']]);
});

it('gives the names of edges between the same nodes their own line, in either direction', () => {
  const line = (source: string, target: string): ElementDefinition => ({ group: 'edges', data: { source, target } });
  const lines = [line('a', 'b'), line('b', 'a'), line('a', 'c')];
  spreadParallelLabels(lines);
  expect(lines.map((e) => e.data.labelShift)).toEqual([-8, 8, undefined]);
});
