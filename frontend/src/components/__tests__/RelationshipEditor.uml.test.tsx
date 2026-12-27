import { expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { server } from '../../test/setup';
import type { Relationship } from '../../types';
import RelationshipEditor from '../RelationshipEditor';

const stored = {
  uuid: 'r1',
  type: 'structural',
  metadata: [{ name: 'orm.fetch', value: 'LAZY' }],
  ends: [
    { entity: 'A', role: 'items', cardinality: 'one', stereotype: 'composition' },
    { entity: 'B', role: 'order', cardinality: 'many' },
  ],
  source: { entity: 'A', name: 'items', cardinality: 'one', stereotype: 'composition' },
  target: { entity: 'B', name: 'order', cardinality: 'many' },
} as unknown as Relationship;

async function open() {
  server.use(
    http.get('/api/services', () => HttpResponse.json({ data: ['shop'] })),
    http.get('/api/services/:s/entities', () => HttpResponse.json({ data: [{ uuid: 'A', name: 'Order' }, { uuid: 'B', name: 'Item' }] })),
  );
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<MemoryRouter><RelationshipEditor isEdit initialData={stored} onSave={onSave} serviceProp="shop" entityProp="Order" /></MemoryRouter>);
  await waitFor(() => expect(screen.getAllByRole('option', { name: 'shop/Order' })).toHaveLength(2));
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save Relationship' }));
  return { onSave, save, saved: () => onSave.mock.calls[0][0] as Relationship };
}

it('saves an untouched relationship as it was stored', async () => {
  const { onSave, save, saved } = await open();
  await save();
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  expect(saved()).toEqual(stored);
});

it('stores an exact multiplicity and a new aggregation in both shapes', async () => {
  const { onSave, save, saved } = await open();
  const [, target] = screen.getAllByLabelText('Multiplicity');
  await userEvent.clear(target);
  await userEvent.type(target, '1..*');
  await userEvent.selectOptions(screen.getAllByLabelText('Aggregation')[0], 'shared');
  await save();
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  expect(saved().ends).toEqual([
    { entity: 'A', role: 'items', cardinality: 'one', aggregation: 'shared' },
    { entity: 'B', role: 'order', cardinality: 'many', multiplicity: '1..*' },
  ]);
  expect(saved().target).toMatchObject({ multiplicity: '1..*' });
  expect(saved().source).toMatchObject({ aggregation: 'shared' });
});

it('refuses what UML does not allow, and says why', async () => {
  const { onSave, save } = await open();
  const [source, target] = screen.getAllByLabelText('Multiplicity');
  await userEvent.clear(source);
  await userEvent.type(source, '0..*');
  await userEvent.clear(target);
  await userEvent.type(target, 'lots');
  await save();
  expect(await screen.findByText(/A part belongs to at most one whole/)).toBeInTheDocument();
  expect(screen.getByText(/Use for example/)).toBeInTheDocument();
  expect(onSave).not.toHaveBeenCalled();
});
