import { expect, it } from 'vitest';
import type { UmlAssociation } from '../../../types/uml';
import { toDiagram, toEdge } from '../diagramModel';

const ref = (name: string) => ({ name, id: name });

it('runs an edge from the class that has the first end to the one it leads to', () => {
  // Order.items : OrderItem [1..*], OrderItem.order : Order.
  const a: UmlAssociation = {
    id: 'a', package: 'orders',
    memberEnds: [{ name: 'items', type: ref('OrderItem'), multiplicity: '1..*', aggregation: 'composite' }, { name: 'order', type: ref('Order') }],
  };
  expect(toEdge(a)).toMatchObject({
    id: 'a', source: 'Order', target: 'OrderItem', label: 'Order -> OrderItem',
    targetEnd: { name: 'items', multiplicity: '1..*', aggregation: 'composite' },
    sourceEnd: { name: 'order', multiplicity: '1' },
  });
  expect(toEdge({ ...a, name: 'contains' }).label).toBe('contains');
});

it('keeps the package of each classifier', () => {
  const { nodes, edges } = toDiagram({ packages: ['orders'], associations: [], classifiers: [{ metaclass: 'Class', id: 'o', name: 'Order', package: 'orders' }] });
  expect(nodes).toMatchObject([{ id: 'o', label: 'Order', service: 'orders' }]);
  expect(edges).toEqual([]);
});
