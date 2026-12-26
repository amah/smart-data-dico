import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BehaviorFlatTable from '../BehaviorFlatTable';
import { umlApi } from '../../services/api';

vi.mock('../../kernel/bootstrap', () => ({ host: {} }));
vi.mock('../../services/api', () => ({ umlApi: { getPackages: vi.fn(), getBehaviors: vi.fn() } }));

const list = {
  stateMachines: [{ id: 'life', name: 'Life', package: 'sales', owner: 'Order', states: 3, transitions: 2, calls: [] }],
  activities: [
    { id: 'pay', name: 'pay', package: 'sales', owner: 'Order', isQuery: false, steps: 2, calls: [], sends: ['paid'], receives: [] },
    { id: 'ship', name: 'ship', package: 'stock/out', owner: 'Parcel', isQuery: false, steps: 1, calls: [], sends: [], receives: ['paid'] },
  ],
  events: [{ id: 'paid', name: 'order.paid', package: 'sales', owner: 'Order', attributes: ['amount'] }, { id: 'open', name: 'shop.open', package: 'stock', attributes: [] }],
};
beforeEach(() => {
  vi.mocked(umlApi.getPackages).mockResolvedValue({ packages: ['sales', 'stock', 'stock/out'].map((path) => ({ path, classifiers: [], cases: [] })), dependencies: [] });
  vi.mocked(umlApi.getBehaviors).mockResolvedValue(list);
});
const show = (address: string, kind: Parameters<typeof BehaviorFlatTable>[0]['kind']) =>
  render(<MemoryRouter initialEntries={[address]}><BehaviorFlatTable kind={kind} /></MemoryRouter>);

describe('BehaviorFlatTable', () => {
  it('lists the state machines, each with its class and its diagram', async () => {
    show('/flat/state-machines', 'state-machines');
    expect(await screen.findByRole('link', { name: 'Life' })).toHaveAttribute('href', '/packages/sales/entities/Order?tab=state-machines');
    expect(screen.getByRole('link', { name: 'State machine of Life' })).toHaveAttribute('href', '/diagram/sales?view=state-machine&of=life');
  });

  it('keeps the activities of a package, and of those inside it', async () => {
    show('/flat/activities?package=stock', 'activities');
    expect(await screen.findByRole('link', { name: 'ship' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'pay' })).toBeNull();
    expect(screen.getByText('order.paid')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sequence of ship' })).toBeInTheDocument();
  });

  it('says who sends and receives an event, and finds it by that', async () => {
    show('/flat/events', 'events');
    expect(await screen.findByText('Order.pay')).toBeInTheDocument();
    expect(screen.getByText('Parcel.ship')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'shop.open' })).toHaveAttribute('href', '/packages/stock');
    fireEvent.change(screen.getByLabelText('Search events'), { target: { value: 'parcel' } });
    await waitFor(() => expect(screen.queryByRole('link', { name: 'shop.open' })).toBeNull());
    fireEvent.change(screen.getByLabelText('Search events'), { target: { value: 'zzz' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByRole('link', { name: 'shop.open' })).toBeInTheDocument();
  });

  it('says when the model could not be read', async () => {
    vi.mocked(umlApi.getBehaviors).mockRejectedValueOnce(new Error('down'));
    show('/flat/events', 'events');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'order.paid' })).toBeInTheDocument();
  });
});
