import { describe, expect, it } from 'vitest';
import { Cardinality } from '../../../types';
import { defaultEndName } from '../defaultEndName';

describe('defaultEndName', () => {
  it.each([
    ['OrderItem', 'orderItems'],
    ['Address', 'addresses'],
    ['Category', 'categories'],
    ['Survey', 'surveys'],
    ['Batch', 'batches'],
  ])('pluralises %s as %s', (entity, expected) => {
    expect(defaultEndName(entity, Cardinality.MANY)).toBe(expected);
  });

  it('keeps the singular for one', () => {
    expect(defaultEndName('Address', Cardinality.ONE)).toBe('address');
  });
});
