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
    ['/cases/c1', { area: 'tables', case: 'c1' }],
    ['/diagram?case=c1', { area: 'diagrams', case: 'c1' }],
    ['/packages/orders/sub', { area: 'tables', package: 'orders/sub' }],
    ['/packages/orders/sub/entities/Order', { area: 'tables', package: 'orders/sub', entity: { package: 'orders/sub', name: 'Order' } }],
    ['/packages/orders/entities/Order/attributes/id', { area: 'tables', package: 'orders', entity: Order }],
    ['/diagram/orders?view=sequence&of=pay', { area: 'diagrams', package: 'orders', view: 'sequence', of: 'pay' }],
    ['/diagram/orders?view=physical', { area: 'diagrams', package: 'orders' }],
    ['/flat/state-machines?package=orders', { area: 'tables', package: 'orders', view: 'state-machine' }],
    ['/flat/events', { area: 'tables' }],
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
    '/diagram/orders?view=state-machine&of=life', '/flat/activities?package=orders&of=pay',
  ])('keeps the package and entity of %s, there and back', (address) => {
    const { area, ...place } = at(address)!;
    const other = area === 'diagrams' ? 'tables' : 'diagrams';
    const there = at(urlIn(other, place))!;
    expect(there).toEqual({ ...place, area: other });
    expect(urlIn(area, there)).toBe(address);
  });

  it('goes from the table of a case to its diagram, and back', () => {
    expect(urlIn('diagrams', { case: 'c1' })).toBe('/diagram?case=c1');
    expect(urlIn('tables', { case: 'c1' })).toBe('/cases/c1');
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
    expect(within({ area: 'diagrams' }, '/packages/orders')).toBe('/diagram/orders');
    expect(within({ area: 'diagrams' }, '/packages/orders/entities/Order')).toBe('/diagram/orders?entity=orders/Order');
    expect(within({ area: 'diagrams' }, '/packages/orders/sub/entities/Order')).toBe('/diagram/orders%2Fsub?entity=orders/sub/Order');
    expect(within({ area: 'diagrams' }, '/packages/orders/entities/Order/attributes/id')).toBe('/packages/orders/entities/Order/attributes/id');
  });
  it('keeps the kind of diagram', () => {
    expect(within({ area: 'diagrams', view: 'activity' }, '/packages/orders')).toBe('/diagram/orders?view=activity');
  });
  it('leaves other links, and links from other pages, as they are', () => {
    expect(within({ area: 'diagrams' }, '/packages/orders/entities/Order?tab=rules')).toBe('/packages/orders/entities/Order?tab=rules');
    expect(within({ area: 'diagrams' }, '/cases/1')).toBe('/cases/1');
    expect(within({ area: 'tables' }, '/packages/orders')).toBe('/packages/orders');
    expect(within(undefined, '/packages/orders')).toBe('/packages/orders');
  });
});

it('goes between the diagram and the table of use cases, components and nodes', () => {
  expect(placeAt('/diagram/sales', '?view=use-case&of=u1')).toMatchObject({ area: 'diagrams', package: 'sales', view: 'use-case', of: 'u1' });
  expect(urlIn('tables', { package: 'sales', view: 'use-case', of: 'u1' })).toBe('/flat/use-cases?package=sales&of=u1');
  expect(placeAt('/flat/deployment', '?of=n1')).toMatchObject({ area: 'tables', view: 'deployment', of: 'n1' });
  expect(urlIn('diagrams', { view: 'deployment', of: 'n1' })).toBe('/diagram?view=deployment&of=n1');
});
