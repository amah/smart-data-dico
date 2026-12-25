import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../test/setup';
import type { UmlClassifier } from '../../../types/uml';
import BehaviorViewer from '../BehaviorViewer';

vi.mock('../BehaviorDiagram', () => ({
  BehaviorDiagram: ({ behavior }: { behavior: { kind: string; operation?: { name: string }; machine?: { name: string } } }) =>
    <figure>{behavior.kind}: {behavior.operation?.name ?? behavior.machine?.name}</figure>,
}));

const order: UmlClassifier = {
  metaclass: 'Class', id: 'o', name: 'Order', package: 'sales/web',
  ownedOperations: [
    { id: 'cancel', name: 'cancel', method: [{ metaclass: 'CallOperationAction', operation: { id: 'refund', name: 'refund', owner: 'Order' } }] },
    { id: 'refund', name: 'refund', method: [{ metaclass: 'SendSignalAction', signalName: 'refunded' }] },
    { id: 'plain', name: 'plain' },
  ],
  ownedBehaviors: [{ metaclass: 'StateMachine', id: 'life', name: 'life', subvertices: [], transitions: [{ source: 'a', target: 'b', effect: [{ id: 'cancel', name: 'cancel' }] }] }],
};
const answer = (classifiers: UmlClassifier[]) =>
  server.use(http.get('*/api/uml/diagram', () => HttpResponse.json({ data: { packages: [], classifiers, associations: [] } })));

const onSelect = vi.fn();
const show = (props: Partial<Parameters<typeof BehaviorViewer>[0]>) =>
  render(<MemoryRouter><BehaviorViewer service="sales" kind="activity" onSelect={onSelect} {...props} /></MemoryRouter>);

describe('BehaviorViewer', () => {
  beforeEach(() => { onSelect.mockClear(); answer([order]); });

  it('offers the operations that have steps, and opens what they call', async () => {
    show({});
    expect(await screen.findByRole('figure')).toHaveTextContent('activity: cancel');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Order::cancel', 'Order::refund']);
    fireEvent.change(screen.getByLabelText('Activity'), { target: { value: 'refund' } });
    expect(onSelect).toHaveBeenLastCalledWith('refund', 'activity');
    fireEvent.click(screen.getByRole('button', { name: 'life' }));
    expect(onSelect).toHaveBeenLastCalledWith('life', 'state-machine');
    expect(screen.getByRole('link', { name: 'Edit in Order' })).toHaveAttribute('href', '/packages/sales/web/entities/Order?tab=actions');
  });

  it('leads from a state machine to the activities it runs', async () => {
    show({ kind: 'state-machine', selected: 'life' });
    expect(await screen.findByRole('figure')).toHaveTextContent('state-machine: life');
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(onSelect).toHaveBeenLastCalledWith('cancel', 'activity');
  });

  it('draws the sequence of an operation, and stays with sequences', async () => {
    show({ kind: 'sequence', selected: 'cancel' });
    expect(await screen.findByRole('figure', { name: 'Sequence diagram of Order::cancel()' })).toHaveTextContent('refunded');
    fireEvent.click(screen.getByRole('button', { name: 'refund' }));
    expect(onSelect).toHaveBeenLastCalledWith('refund', 'sequence');
  });

  it('says where to add one when there is none', async () => {
    answer([]);
    show({ kind: 'state-machine' });
    await waitFor(() => expect(screen.getByText('No state machines')).toBeInTheDocument());
  });
});
