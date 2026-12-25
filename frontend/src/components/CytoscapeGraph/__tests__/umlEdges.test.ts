import { expect, it } from 'vitest';
import type { GraphEdge, GraphNode } from '../../../types';
import { withMultiplicities } from '../../../utils/uml';
import type { Relationship } from '../../../types';
import { endLabelOffset } from '../cytoscapeStylesheet';
import { buildInheritanceEdges } from '../inheritanceEdges';
import { mapGraphDataToCytoscape } from '../mapGraphDataToCytoscape';
import { buildViewElements } from '../viewElementBuilders';

const edge = (extra: Partial<GraphEdge>): GraphEdge => ({ id: 'e', source: 'A', target: 'B', label: '', sourceCardinality: 'one', targetCardinality: 'many', ...extra });
const draw = (...edges: GraphEdge[]) => mapGraphDataToCytoscape([], edges)[0].data;

it('draws exact multiplicities and the diamond the model states', () => {
  expect(draw(edge({ sourceName: 'items', targetMultiplicity: '1..*', sourceMultiplicity: '1', sourceAggregation: 'composite' })))
    .toMatchObject({ sourceEndLabel: '1', targetEndLabel: 'items 1..*', sourceArrow: 'diamond', targetArrow: 'none' });
  expect(draw(edge({ targetAggregation: 'shared' }))).toMatchObject({ sourceArrow: 'none', targetArrow: 'diamond-hollow', targetEndLabel: '*' });
});

it('names and points at the entity that a one-way association reaches', () => {
  expect(draw(edge({ sourceName: 'items' }))).toMatchObject({ sourceEndLabel: '', targetEndLabel: 'items *', sourceArrow: 'none', targetArrow: 'vee' });
  expect(draw(edge({ targetName: 'order' }))).toMatchObject({ sourceEndLabel: 'order', targetEndLabel: '*', sourceArrow: 'vee', targetArrow: 'none' });
});

it('writes kind and stereotype above the name, in every view of the model', () => {
  const nodes = [
    { id: 'c', label: 'Currency', type: 'entity', service: 's', data: { uuid: 'c', name: 'Currency', kind: 'enumeration', stereotype: 'value-object', attributes: [], literals: [{ name: 'EUR' }] } },
    { id: 'a', label: 'Account', type: 'entity', service: 's', data: { uuid: 'a', name: 'Account', stereotype: 'secured', additionalStereotypes: ['value-object'], attributes: [] } },
    { id: 'p', label: 'Party', type: 'entity', service: 's', data: { uuid: 'p', name: 'Party', kind: 'class', isAbstract: true, stereotype: 'gone', attributes: [] } },
  ] as unknown as GraphNode[];
  const options = {
    // One that only records data stays out, and so does its look.
    stereotypes: new Map([['value-object', { name: 'Value Object' }], ['secured', { name: 'Secured', showInDiagrams: false }]]),
    elementStyles: [{ name: 'secured', badge: 'S' }, { name: 'value-object', badge: 'VO' }],
    compiledStyleRules: [],
  };
  for (const orm of [false, true]) {
    const [currency, account, party] = buildViewElements('structural', nodes, [], undefined, { ...options, orm });
    expect(currency.data).toMatchObject({ displayLabel: '«enumeration, Value Object»\nCurrency', styleName: 'value-object', literals: [{ name: 'EUR' }] });
    expect(account.data).toMatchObject({ displayLabel: '«Value Object»\nAccount', styleName: 'value-object' });
    expect(party.data).toMatchObject({ displayLabel: '«gone»\nParty', isAbstract: true });
  }
  expect(buildViewElements('physical', nodes, [], undefined, options)[2].data).not.toHaveProperty('isAbstract');
});

it('leaves room for the arrowhead next to an end label', () => {
  expect(endLabelOffset('*')).toBe(22);
  expect(endLabelOffset('customer', 'vee')).toBeGreaterThan(endLabelOffset('customer') + 10);
  expect(endLabelOffset('x'.repeat(200))).toBeLessThan(80);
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
