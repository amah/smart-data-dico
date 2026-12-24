import { expect, it } from 'vitest';
import type { GraphEdge, GraphNode } from '../../../types';
import { withMultiplicities } from '../../../utils/uml';
import type { Relationship } from '../../../types';
import { buildInheritanceEdges } from '../inheritanceEdges';
import { mapGraphDataToCytoscape } from '../mapGraphDataToCytoscape';

const edge = (extra: Partial<GraphEdge>): GraphEdge => ({ id: 'e', source: 'A', target: 'B', label: '', sourceCardinality: 'one', targetCardinality: 'many', ...extra });
const draw = (...edges: GraphEdge[]) => mapGraphDataToCytoscape([], edges)[0].data;

it('draws exact multiplicities and the diamond the model states', () => {
  expect(draw(edge({ sourceName: 'items', targetMultiplicity: '1..*', sourceMultiplicity: '1', sourceAggregation: 'composite' })))
    .toMatchObject({ sourceEndLabel: 'items 1', targetEndLabel: '1..*', sourceArrow: 'diamond', targetArrow: 'none' });
  expect(draw(edge({ targetAggregation: 'shared' }))).toMatchObject({ sourceArrow: 'none', targetArrow: 'diamond-hollow', targetEndLabel: '*' });
});

it('keeps the ends straight when two reciprocal records are merged', () => {
  const data = draw(edge({}), edge({ id: 'f', source: 'B', target: 'A', sourceMultiplicity: '2..5', targetAggregation: 'composite' }));
  expect(data).toMatchObject({ source: 'A', targetEndLabel: '2..5', sourceArrow: 'diamond', targetArrow: 'none' });
});

it('draws several supertypes and interfaces, and reads the older orm.extends', () => {
  const node = (id: string, data: object): GraphNode => ({ id, label: id, type: 'entity', service: 's', data } as unknown as GraphNode);
  const edges = buildInheritanceEdges([
    node('Person', { extends: ['Party', 'Actor'], implements: ['Payable', 'Missing'] }),
    node('Party', {}), node('Actor', {}), node('Payable', { kind: 'interface' }),
    node('Company', { metadata: [{ name: 'orm.extends', value: 'Party' }] }),
  ]);
  expect(edges.map((e) => [e.data.id, !!e.data.realization])).toEqual([
    ['isa:Person->Party', false], ['isa:Person->Actor', false], ['real:Person->Payable', true], ['isa:Company->Party', false],
  ]);
});

it('edits a multiplicity in both stored shapes, and only when it changed', () => {
  const rel = { source: { entity: 'A', cardinality: 'one' }, target: { entity: 'B', cardinality: 'many' }, ends: [{ entity: 'A', cardinality: 'one' }, { entity: 'B', cardinality: 'many' }] } as unknown as Relationship;
  const next = withMultiplicities(rel, '1', '0..1');
  expect(next.source).toBe(rel.source);
  expect(next.target).toEqual({ entity: 'B', cardinality: 'one', multiplicity: '0..1' });
  expect(next.ends![1]).toEqual(next.target);
});
