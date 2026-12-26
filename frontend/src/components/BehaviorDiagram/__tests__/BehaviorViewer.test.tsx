import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../test/setup';
import type { BehaviorList } from '../../../types/behaviors';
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
  ],
  ownedBehaviors: [{ metaclass: 'StateMachine', id: 'life', name: 'life', subvertices: [], transitions: [{ source: 'a', target: 'b', effect: [{ id: 'cancel', name: 'cancel' }] }] }],
};
const at = { package: 'sales/web', owner: 'Order' };
const activity = { ...at, isQuery: false, steps: 1, calls: [], sends: [], receives: [] };
const list: BehaviorList = {
  stateMachines: [{ id: 'life', name: 'life', ...at, states: 2, transitions: 1, calls: ['cancel'] }],
  activities: [
    { ...activity, id: 'cancel', name: 'cancel', calls: ['refund'] },
    { ...activity, id: 'refund', name: 'refund' },
    { ...activity, id: 'send', name: 'send', package: 'mail', owner: 'Mailer' },
  ],
  events: [],
};
const answer = (data: BehaviorList) => server.use(
  http.get('*/api/uml/behaviors', () => HttpResponse.json({ data })),
  http.get('*/api/uml/classifier', () => HttpResponse.json({ data: { classifier: order, associations: [], specializations: [], usedBy: [] } })),
);

const onSelect = vi.fn();
const show = (props: Partial<Parameters<typeof BehaviorViewer>[0]>) =>
  render(<MemoryRouter><BehaviorViewer service="sales" kind="activity" onSelect={onSelect} {...props} /></MemoryRouter>);
const namesIn = (list: HTMLElement) => within(list).getAllByRole('listitem').map((o) => o.textContent);

describe('BehaviorViewer', () => {
  beforeEach(() => { onSelect.mockClear(); answer(list); });

  it('lists the activities of a package, also of those inside it, and leads to their class', async () => {
    show({});
    expect(await screen.findByRole('figure')).toHaveTextContent('activity: cancel');
    const choices = screen.getByRole('navigation', { name: 'activities' });
    expect(namesIn(choices)).toEqual(['cancel', 'refund']);
    fireEvent.click(within(choices).getByRole('button', { name: 'refund' }));
    expect(onSelect).toHaveBeenLastCalledWith('refund', 'activity');
    fireEvent.click(screen.getByRole('button', { name: 'life' }));
    expect(onSelect).toHaveBeenLastCalledWith('life', 'state-machine');
    expect(screen.getByRole('link', { name: 'Edit in Order' })).toHaveAttribute('href', '/packages/sales/web/entities/Order?tab=actions');
    expect(screen.getByRole('link', { name: 'Order' })).toHaveAttribute('href', '/diagram/sales%2Fweb?view=structural&entity=sales%2Fweb%2FOrder');
  });

  it('lists those of the whole model, and finds them by class or name', async () => {
    show({ service: undefined });
    const choices = await screen.findByRole('navigation', { name: 'activities' });
    expect(namesIn(choices)).toEqual(['cancel', 'refund', 'send']);
    fireEvent.change(within(choices).getByRole('textbox'), { target: { value: 'mailer' } });
    expect(namesIn(choices)).toEqual(['send']);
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
    fireEvent.click(screen.getAllByRole('button', { name: 'refund' })[1]);
    expect(onSelect).toHaveBeenLastCalledWith('refund', 'sequence');
  });

  it('says where to add one when there is none', async () => {
    show({ kind: 'state-machine', service: 'mail' });
    expect(await screen.findByText('No state machines in mail')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show those of the whole model' })).toHaveAttribute('href', '/diagram?view=state-machine');
  });
});
