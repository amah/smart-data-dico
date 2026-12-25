import { expect, it } from 'vitest';
import type { Relationship } from '../../../types';
import { withMultiplicities } from '../../../utils/uml';
import { endLabelOffset } from '../cytoscapeStylesheet';
import type { DiagramEdge } from '../diagramModel';
import { mapGraphDataToCytoscape } from '../mapGraphDataToCytoscape';
import { buildViewElements } from '../viewElementBuilders';
import { cls, edge } from './fixtures';

const draw = (...edges: DiagramEdge[]) => mapGraphDataToCytoscape([], edges)[0].data;

it('draws exact multiplicities and the diamond the model states', () => {
  expect(draw(edge('A', 'B', { sourceEnd: { multiplicity: '1' }, targetEnd: { name: 'items', multiplicity: '1..*', aggregation: 'composite' } })))
    .toMatchObject({ sourceEndLabel: '1', targetEndLabel: 'items 1..*', sourceArrow: 'diamond', targetArrow: 'none' });
});

it('names and points at the entity that a one-way association reaches', () => {
  expect(draw(edge('A', 'B', { targetEnd: { name: 'items', multiplicity: '*' } }))).toMatchObject({ sourceEndLabel: '', targetEndLabel: 'items *', sourceArrow: 'none', targetArrow: 'vee' });
});

it('writes kind and stereotype above the name, in every view of the model', () => {
  const nodes = [
    cls('Currency', { metaclass: 'Enumeration', stereotypes: ['value-object'], ownedLiterals: ['EUR', { name: 'USD', label: 'Dollar' }] }),
    cls('Account', { stereotypes: ['secured', 'value-object'] }),
    cls('Party', { isAbstract: true, stereotypes: ['gone'] }),
  ];
  const options = {
    // One that only records data stays out, and so does its look.
    stereotypes: new Map([['value-object', { name: 'Value Object' }], ['secured', { name: 'Secured', showInDiagrams: false }]]),
    elementStyles: [{ name: 'secured', badge: 'S' }, { name: 'value-object', badge: 'VO' }],
    compiledStyleRules: [],
  };
  for (const orm of [false, true]) {
    const [currency, account, party] = buildViewElements('structural', nodes, [], undefined, { ...options, orm });
    expect(currency.data).toMatchObject({ displayLabel: '«enumeration, Value Object»\nCurrency', styleName: 'value-object', literals: [{ name: 'EUR' }, { name: 'USD', label: 'Dollar' }] });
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

it('edits a multiplicity in both stored shapes, and only when it changed', () => {
  const rel = { source: { entity: 'A', cardinality: 'one' }, target: { entity: 'B', cardinality: 'many' }, ends: [{ entity: 'A', cardinality: 'one' }, { entity: 'B', cardinality: 'many' }] } as unknown as Relationship;
  const next = withMultiplicities(rel, '1', '0..1');
  expect(next.source).toBe(rel.source);
  expect(next.target).toEqual({ entity: 'B', cardinality: 'one', multiplicity: '0..1' });
  expect(next.ends![1]).toEqual(next.target);
});
