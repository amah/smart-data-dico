/** Generalizations and realizations are edges of their own, never associations (#185). */
import { expect, it } from 'vitest';
import { buildInheritanceEdges } from '../inheritanceEdges';
import { buildLogicalElements } from '../logicalElements';
import { cls, persistence } from './fixtures';

const to = (...names: string[]) => names.map((name) => ({ name, id: name }));
const PAYMENT = cls('Payment', persistence('MappedClass', { inheritanceStrategy: 'SINGLE_TABLE' }));
const CARD = cls('CardPayment', { generalizations: to('Payment') });

it('draws every superclass and interface on the canvas, once', () => {
  const edges = buildInheritanceEdges([
    cls('Person', { generalizations: [...to('Party', 'Actor', 'Party'), { name: 'Unknown' }], interfaceRealizations: to('Payable', 'Elsewhere') }),
    cls('Party'), cls('Actor'), cls('Payable', { metaclass: 'Interface' }), cls('Loop', { generalizations: to('Loop') }),
  ]);
  expect(edges.map((e) => [e.data.id, !!e.data.realization])).toEqual([
    ['isa:Person->Party', false], ['isa:Person->Actor', false], ['real:Person->Payable', true],
  ]);
  expect(edges[0].data).toMatchObject({ edgeKind: 'inheritance', sourceEndLabel: '', targetEndLabel: '' });
});

it('shows the inheritance strategy at the root, on the node and on the edge', () => {
  const els = buildLogicalElements([PAYMENT, CARD], []);
  expect(els.find((e) => e.data.id === 'Payment')!.data.displayLabel).toBe('Payment\n{SINGLE_TABLE}');
  const edges = els.filter((e) => e.group === 'edges');
  expect(edges).toHaveLength(1);
  expect(edges[0].data).toMatchObject({ edgeKind: 'inheritance', label: 'SINGLE_TABLE' });
});
