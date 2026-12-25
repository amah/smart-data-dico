import { describe, expect, it } from 'vitest';
import { placeAt, urlIn, within } from '../areas';

const at = (address: string) => {
  const [path, search] = address.split('?');
  return placeAt(path, search ? `?${search}` : '');
};
const Order = { package: 'orders', name: 'Order' };

describe('placeAt', () => {
  it.each([
    ['/diagram', { area: 'diagrams' }],
    ['/diagram?package=orders', { area: 'diagrams', package: 'orders' }],
    ['/diagram/orders', { area: 'diagrams', package: 'orders' }],
    ['/diagram/orders/Order', { area: 'diagrams', package: 'orders', entity: Order }],
    ['/diagram?entity=orders/Order', { area: 'diagrams', entity: Order }],
    ['/flat/entities?package=orders&entity=orders/Order', { area: 'tables', package: 'orders', entity: Order }],
    ['/packages/orders', { area: 'tables', package: 'orders' }],
    ['/packages/orders/sub', { area: 'tables', package: 'orders' }],
    ['/packages/orders/entities/Order/attributes/id', { area: 'tables', package: 'orders', entity: Order }],
    ['/packages/orders/entities/create', { area: 'tables', package: 'orders' }],
  ])('%s', (address, place) => {
    expect(at(address)).toEqual(place);
  });

  it('is nothing for pages outside both areas', () => {
    expect(at('/quality')).toBeNull();
    expect(at('/')).toBeNull();
  });

  it('ignores an entity it cannot make sense of', () => {
    expect(at('/diagram?entity=Order')?.entity).toBeUndefined();
    expect(at('/diagram?entity=orders/')?.entity).toBeUndefined();
  });
});

describe('switching areas', () => {
  it.each([
    '/diagram', '/diagram/orders', '/diagram/orders?entity=orders/Order',
    '/flat/packages', '/flat/entities?package=orders&entity=orders/Order',
  ])('keeps the package and entity of %s, there and back', (address) => {
    const { area, ...place } = at(address)!;
    const other = area === 'diagrams' ? 'tables' : 'diagrams';
    const there = at(urlIn(other, place))!;
    expect(there).toEqual({ ...place, area: other });
    expect(urlIn(area, there)).toBe(address);
  });

  it('opens the package of an entity rather than all of them', () => {
    expect(urlIn('diagrams', { entity: Order })).toBe('/diagram/orders?entity=orders/Order');
  });

  it('survives names with unusual characters', () => {
    const place = { package: 'a & b', entity: { package: 'a & b', name: 'C#?' } };
    expect(at(urlIn('diagrams', place))).toEqual({ area: 'diagrams', ...place });
    expect(at(urlIn('tables', place))).toEqual({ area: 'tables', ...place });
  });
});

describe('within', () => {
  it('keeps package and entity links in the diagrams', () => {
    expect(within('diagrams', '/packages/orders')).toBe('/diagram/orders');
    expect(within('diagrams', '/packages/orders/entities/Order')).toBe('/diagram/orders?entity=orders/Order');
  });
  it('leaves other links, and links from other pages, as they are', () => {
    expect(within('diagrams', '/packages/orders/entities/Order?tab=rules')).toBe('/packages/orders/entities/Order?tab=rules');
    expect(within('diagrams', '/cases/1')).toBe('/cases/1');
    expect(within('tables', '/packages/orders')).toBe('/packages/orders');
    expect(within(undefined, '/packages/orders')).toBe('/packages/orders');
  });
});
