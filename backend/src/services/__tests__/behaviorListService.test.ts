import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import { listBehaviors } from '../behaviorListService.js';

jest.mock('../../utils/logger');

const SALES = `
package: sales/web
packagedElements:
  - { metaclass: Signal, id: opened, name: shop.opened }
  - metaclass: Class
    id: order
    name: Order
    nestedClassifiers: [{ metaclass: Signal, id: paid, name: order.paid, ownedAttributes: [{ id: at, name: amount }] }]
    ownedOperations:
      - id: pay
        name: pay
        description: Takes the money
        method:
          - metaclass: ConditionalNode
            test: ok
            then: [{ metaclass: SendSignalAction, signal: order.paid }]
            else: [{ metaclass: CallOperationAction, operation: cancel }]
      - { id: cancel, name: cancel, isQuery: false, method: [{ metaclass: AcceptEventAction, signal: sales::web::shop.opened }] }
      - { id: total, name: total, isQuery: true }
    ownedBehaviors:
      - metaclass: StateMachine
        id: life
        name: life
        subvertices:
          - { metaclass: Pseudostate, kind: initial, name: start }
          - { metaclass: State, name: open, subvertices: [{ metaclass: State, name: waiting }] }
          - { metaclass: FinalState, name: closed }
        transitions: [{ source: open, target: closed, trigger: pay, effect: [pay] }]
  - metaclass: Class
    id: old
    name: Old
    appliedStereotypes: { dico::View: { hidden: true } }
    ownedOperations: [{ id: x, name: x, method: [{ metaclass: OpaqueAction, body: y }] }]
`;

afterEach(() => storageRegistry.reset());

it('lists what classes do, and who uses what, without the hidden classes', async () => {
  const memory = new InMemoryStorageBackend();
  const files = { 'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', 'sales/web/package.uml.yaml': SALES };
  for (const [path, text] of Object.entries(files)) await memory.write(wsId('dictionaries'), pathOf(path), text, { createParents: true });
  storageRegistry.setBackend(new UmlStorageBackend(memory));

  const { stateMachines, activities, events } = await listBehaviors();
  expect(stateMachines).toEqual([{ id: 'life', name: 'life', description: undefined, package: 'sales/web', owner: 'Order', states: 3, transitions: 1, calls: ['pay'] }]);
  expect(activities).toEqual([
    { id: 'pay', name: 'pay', description: 'Takes the money', package: 'sales/web', owner: 'Order', isQuery: false, steps: 3, calls: ['cancel'], sends: ['paid'], receives: [] },
    { id: 'cancel', name: 'cancel', description: undefined, package: 'sales/web', owner: 'Order', isQuery: false, steps: 1, calls: [], sends: [], receives: ['opened'] },
  ]);
  expect(events).toEqual([
    { id: 'paid', name: 'order.paid', description: undefined, package: 'sales/web', owner: 'Order', attributes: ['amount'] },
    { id: 'opened', name: 'shop.opened', description: undefined, package: 'sales/web', owner: undefined, attributes: [] },
  ]);
});
