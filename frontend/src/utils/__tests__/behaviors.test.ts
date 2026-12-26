import { expect, it } from 'vitest';
import { classesInvolved } from '../behaviors';

const activity = (id: string, owner: string, more = {}) =>
  ({ id, name: id, package: 'p', owner, isQuery: false, steps: 1, calls: [], sends: [], receives: [], ...more });

it('finds who takes part: called operations, also through others, and receivers of events', () => {
  const activities = [
    activity('checkout', 'Cart', { calls: ['pay'] }),
    activity('pay', 'Payment', { sends: ['paid'], calls: ['checkout', 'gone'] }),
    activity('ship', 'Shipment', { receives: ['paid'], calls: ['pack'] }),
    activity('pack', 'Warehouse'),
  ];
  expect(classesInvolved({ activities, stateMachines: [], events: [] }, 'checkout').map((c) => c.owner)).toEqual(['Cart', 'Payment', 'Shipment']);
});

it('goes no deeper than a sequence is drawn', () => {
  const activities = Array.from({ length: 50 }, (_, i) => activity(`o${i}`, `C${i}`, { calls: [`o${i + 1}`] }));
  expect(classesInvolved({ activities, stateMachines: [], events: [] }, 'o0').map((c) => c.owner)).toEqual(['C0', 'C1', 'C2', 'C3', 'C4']);
});
