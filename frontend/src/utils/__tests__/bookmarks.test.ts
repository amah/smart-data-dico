import { describe, expect, it } from 'vitest';
import { addressOf, targetAt, visitedAt } from '../bookmarks';

const at = (address: string) => {
  const [path, search] = address.split('?');
  return [path, search ? `?${search}` : ''] as const;
};

describe('what a page is about', () => {
  it.each([
    ['/packages/a/b', { kind: 'package', package: 'a/b' }],
    ['/packages/a/b/entities/X', { kind: 'class', package: 'a/b', name: 'X' }],
    ['/flat/entities?package=a&entity=a/X', { kind: 'class', package: 'a', name: 'X' }],
    ['/flat/entities?package=a', { kind: 'package', package: 'a' }],
    ['/flat/events', { kind: 'page', address: '/flat/events', name: 'Events' }],
    ['/diagram/a', { kind: 'package', package: 'a' }],
    ['/diagram/a?view=sequence&of=1', { kind: 'page', address: '/diagram/a?view=sequence', name: 'Sequence diagrams in a' }],
    ['/quality', undefined],
    ['/packages/a%2', { kind: 'package', package: 'a%2' }],
  ])('%s', (address, target) => {
    expect(targetAt(...at(address))).toEqual(target);
  });

  it('is only remembered as recent when it is an element', () => {
    expect(visitedAt(...at('/diagram/a?view=sequence&of=1'))).toMatchObject({ kind: 'activity', id: '1' });
    expect(visitedAt(...at('/flat/events'))).toBeUndefined();
  });
});

it('opens a behaviour in the page of its class, outside the diagrams', () => {
  const life = { key: 'k', kind: 'state-machine' as const, name: 'life', package: 'a/b', owner: 'X', id: '1' };
  expect(addressOf(life, null)).toBe('/packages/a/b/entities/X?tab=state-machines');
  expect(addressOf(life, { area: 'diagrams' })).toBe('/diagram/a%2Fb?view=state-machine&of=1');
});
