import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { entityApi, stereotypeApi } from '../../services/api';
import { Cardinality, type Package, type Relationship } from '../../types';
import RelationshipList, { seenFrom } from '../RelationshipList';

// Order.items : Item [1..*], Item.order : Order. An end is stored with its own entity's field.
const LINES: Relationship = {
  uuid: 'lines', description: 'Order lines',
  source: { entity: 'order', cardinality: Cardinality.ONE, name: 'items', aggregation: 'composite' },
  target: { entity: 'item', cardinality: Cardinality.MANY, multiplicity: '1..*', name: 'order' },
};
const PAYS: Relationship = {
  uuid: 'pays',
  source: { entity: 'payment', cardinality: Cardinality.MANY, name: 'order' },
  target: { entity: 'order', cardinality: Cardinality.ONE },
};

it('reads an association from either side', () => {
  expect(seenFrom('order', LINES)).toEqual({ field: 'items', entity: 'item', multiplicity: '1..*', opposite: 'order', oppositeMultiplicity: '1', aggregation: 'composite', isSource: true });
  expect(seenFrom('item', LINES)).toEqual({ field: 'order', entity: 'order', multiplicity: '1', opposite: 'items', oppositeMultiplicity: '1..*', aggregation: 'none', isSource: false });
  const symmetric = { ...LINES, ends: [{ entity: 'order', role: 'lines', cardinality: Cardinality.ONE }, { entity: 'item', cardinality: Cardinality.MANY }] } as Relationship;
  expect(seenFrom('order', symmetric).field).toBe('lines');
});

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(stereotypeApi, 'getAll').mockResolvedValue([]);
  const pkg = (name: string, ...entities: string[]) => ({ id: name, name, entities: entities.map((e) => ({ uuid: e.toLowerCase(), name: e, attributes: [] })) }) as unknown as Package;
  vi.spyOn(entityApi, 'getAllPackages').mockResolvedValue([pkg('orders', 'Order', 'Item'), pkg('payments', 'Payment')]);
});

it('lists what the entity calls each other one, with its exact multiplicity', async () => {
  render(
    <MemoryRouter>
      <RelationshipList relationships={[LINES, PAYS]} packageOf={new Map([['pays', 'payments']])} entityUuid="order" entityName="Order" serviceName="orders" />
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.getByText('Payment')).toBeInTheDocument());
  const cells = screen.getAllByRole('row').map((row) => within(row).queryAllByRole('cell').map((c) => c.textContent).filter(Boolean));
  expect(cells).toEqual(expect.arrayContaining([
    ['items', 'Item', '1..*', 'order [1]', 'owns', 'Order lines'],
    ['not navigable', 'Paymentxsvc', '*', 'order [1]', 'association', 'no description'],
  ]));
});
