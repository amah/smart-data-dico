/** Associations between the same pair become one edge (#bidi). */
import { expect, it } from 'vitest';
import { mergeEdges } from '../mergeEdges';
import { edge, mapped } from './fixtures';

it('joins what both sides say, in the direction of the first', () => {
  const merged = mergeEdges([
    edge('A', 'B', { id: 'fwd', targetEnd: { name: 'items', multiplicity: '*' } }),
    edge('B', 'A', { id: 'back', targetEnd: { name: 'order', multiplicity: '1' }, sourceEnd: { aggregation: 'composite', multiplicity: '1..*' } }),
  ]);
  expect(merged).toHaveLength(1);
  expect(merged[0]).toMatchObject({
    id: 'fwd', source: 'A', target: 'B', associationIds: ['fwd', 'back'],
    sourceEnd: { name: 'order', multiplicity: '1' },
    targetEnd: { name: 'items', multiplicity: '*', aggregation: 'composite' },
  });
});

it('keeps other pairs, and a class linked to itself, apart', () => {
  expect(mergeEdges([edge('A', 'B'), edge('B', 'C'), edge('A', 'A')]).map((e) => e.associationIds)).toEqual([['A-B'], ['B-C'], ['A-A']]);
});

it('takes the mapping from the one that has it', () => {
  const [m] = mergeEdges([edge('A', 'B'), edge('B', 'A', mapped({ fetch: 'LAZY' }))]);
  expect(m.appliedStereotypes).toEqual(mapped({ fetch: 'LAZY' }).appliedStereotypes);
});
