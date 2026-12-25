/** UML decorations of association edges (#uml). */
import { describe, expect, it } from 'vitest';
import { isMappedComposition, mappedArrows, navigabilityArrows, structuralArrows } from '../arrowShapes';
import { edge, mapped } from './fixtures';

const ends = (sourceName?: string, targetName?: string) => edge('A', 'B', { sourceEnd: { name: sourceName }, targetEnd: { name: targetName } });

describe('navigabilityArrows', () => {
  it.each([
    ['both ways → a plain line', 'a', 'b', 'none', 'none'],
    ['to the source only', 'a', undefined, 'vee', 'none'],
    ['to the target only', undefined, 'b', 'none', 'vee'],
    ['neither way', undefined, undefined, 'none', 'none'],
    ['a blank name is no name', ' ', 'b', 'none', 'vee'],
  ])('%s', (_, a, b, sourceArrow, targetArrow) => {
    expect(navigabilityArrows(ends(a, b))).toEqual({ sourceArrow, targetArrow });
  });
});

it('puts the diamond at the whole, opposite the part', () => {
  expect(structuralArrows(edge('A', 'B', { targetEnd: { name: 'b', aggregation: 'composite' } }))).toEqual({ sourceArrow: 'diamond', targetArrow: 'none' });
  expect(structuralArrows(edge('A', 'B', { sourceEnd: { aggregation: 'shared' } }))).toEqual({ sourceArrow: 'none', targetArrow: 'diamond-hollow' });
});

it('sees strong ownership in the mapping', () => {
  expect(isMappedComposition(mapped({ orphanRemoval: true }))).toBe(true);
  expect(isMappedComposition(mapped({ cascade: ['ALL'] }))).toBe(true);
  expect(isMappedComposition(mapped({ cascade: 'PERSIST, REMOVE' }))).toBe(true);
  expect(isMappedComposition(mapped({ cascade: ['PERSIST', 'MERGE'] }))).toBe(false);
  expect(isMappedComposition(mapped({ fetch: 'LAZY' }))).toBe(false);
  expect(isMappedComposition({})).toBe(false);
});

describe('mappedArrows', () => {
  const owned = mapped({ orphanRemoval: true });
  const one = { multiplicity: '1' };
  const many = { multiplicity: '*' };

  it('takes the side there is one of as the whole', () => {
    expect(mappedArrows(edge('A', 'B', { sourceEnd: one, targetEnd: many, ...owned }))).toEqual({ sourceArrow: 'diamond', targetArrow: 'none', edgeType: 'composition' });
    expect(mappedArrows(edge('A', 'B', { sourceEnd: many, targetEnd: one, ...owned }))).toEqual({ sourceArrow: 'none', targetArrow: 'diamond', edgeType: 'composition' });
  });

  it('stays a reference when neither side can be the whole, or nothing is owned', () => {
    expect(mappedArrows(edge('A', 'B', { sourceEnd: many, targetEnd: { ...many, name: 'bs' }, ...owned }))).toEqual({ sourceArrow: 'none', targetArrow: 'vee', edgeType: 'reference' });
    expect(mappedArrows(edge('A', 'B', { sourceEnd: one, targetEnd: many })).edgeType).toBe('reference');
  });

  it('prefers the aggregation the model states', () => {
    expect(mappedArrows(edge('A', 'B', { sourceEnd: one, targetEnd: { ...many, aggregation: 'shared' }, ...owned })))
      .toEqual({ sourceArrow: 'diamond-hollow', targetArrow: 'none', edgeType: 'reference' });
  });
});
