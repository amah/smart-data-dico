/** Moving, deleting and changing classes of a project in the UML format, and events, through the services the app uses. */
import type { Entity } from '../../models/EntitySchema.js';
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { LogicalProjection, type ProjectionInvalidationEvent } from '../../storage/projection/LogicalProjection.js';
import { registerProjection, resetProjectionRegistry } from '../../storage/projection/ProjectionRegistry.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import { checkModel } from '../../uml/checkModel.js';
import type { UmlClassifier } from '../../uml/types.js';
import { eventService } from '../eventService.js';
import { serviceService } from '../serviceService.js';
import { readUmlModel } from '../umlModelService.js';

jest.mock('../../utils/logger');

const WS = wsId('dictionaries');
const ID = '11111111-1111-4111-8111-111111111111';
const ORDER = `# All about orders
package: sales
packagedElements:
  # Why it is there
  - metaclass: Class
    id: ${ID}
    name: Order
    generalizations: [Document]
    ownedAttributes:
      - { name: phones, type: String, multiplicity: 2..5 } # at most five
      - { name: status, type: Status }
      - { name: address, type: Address }
    nestedClassifiers:
      - metaclass: Enumeration
        name: Status
        description: Where it is
        ownedLiterals: [{ name: NEW, description: Just in }, PAID]
      - { metaclass: DataType, name: Spare, ownedAttributes: [{ name: a, type: String }] }
      - { metaclass: Signal, name: Paid, ownedAttributes: [{ name: total, type: Real }] }
    ownedOperations:
      - name: pay
        ownedParameters: [{ name: to, type: Address }]
        method: [{ metaclass: SendSignalAction, signal: Paid }]
    ownedBehaviors:
      - metaclass: StateMachine
        name: life
        subvertices: [{ metaclass: State, name: NEW }, { metaclass: State, name: PAID }]
        transitions: [{ source: NEW, target: PAID, effect: [pay] }]
    ownedRules: [{ name: note, specification: x > 0 }]
`;
const REST = `package: sales
packagedElements:
  - { metaclass: Class, name: Document }
  - { metaclass: Class, name: Address }
  - { metaclass: Interface, name: Payer }
  - { metaclass: Class, name: Refund, ownedAttributes: [{ name: from, type: 'Order::Status' }] }
  - { metaclass: Component, name: Shop, provided: [Payer], realizations: [Order] }
  - { metaclass: Actor, name: Order }
  - { metaclass: UseCase, name: Place }
  - { metaclass: Association, memberEnds: [{ type: Order }, { type: Place }] }
  - { metaclass: Association, id: link, memberEnds: [{ name: order, type: Order }, { name: lines, type: Address, multiplicity: '*' }] }
  - { metaclass: Package, name: Ordering, elementImports: [Order], appliedStereotypes: { 'dico::Case': {} } }
`;

let memory: InMemoryStorageBackend;
let events: ProjectionInvalidationEvent[];
beforeEach(async () => {
  memory = new InMemoryStorageBackend();
  const files = {
    'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', 'sales/package.uml.yaml': 'package: sales\n',
    'sales/Order.uml.yaml': ORDER, 'sales/rest.uml.yaml': REST, 'people/package.uml.yaml': 'package: people\n',
  };
  for (const [path, text] of Object.entries(files)) await memory.write(WS, pathOf(path), text, { createParents: true });
  const backend = new UmlStorageBackend(memory);
  storageRegistry.setBackend(backend);
  const projection = new LogicalProjection(backend, WS);
  registerProjection(WS, projection);
  events = [];
  projection.onInvalidate((e) => events.push(e));
});
afterEach(() => { storageRegistry.reset(); resetProjectionRegistry(); });

const text = async (path: string): Promise<string> => String(await memory.read(WS, pathOf(path)));
const find = async (name: string) => {
  const found = (await readUmlModel()).classifiers.find((c) => c.element.name === name)!;
  return { package: found.package, element: found.element as UmlClassifier };
};
const errors = async () => checkModel((await readUmlModel()).model).filter((p) => p.severity === 'error').map((p) => `${p.at} ${p.message}`);

it('moves a class with everything in it, and what refers to it follows', async () => {
  expect(await errors()).toEqual([]);
  const before = (await find('Order')).element;
  expect(await serviceService.moveEntity('sales', 'Order', 'people')).toEqual({ success: true, errors: [] });

  const { package: home, element } = await find('Order');
  expect(home).toBe('people');
  const withoutNames = (c: UmlClassifier) => JSON.stringify(c).replace(/sales::/g, '');
  expect(withoutNames(element)).toBe(withoutNames(before));
  expect(await errors()).toEqual([]);
  const model = (await readUmlModel()).model.packages.find((p) => p.path === 'sales')!;
  expect(model.packagedElements).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Refund', ownedAttributes: [expect.objectContaining({ type: 'people::Order::Status' })] }),
    expect.objectContaining({ name: 'Shop', realizations: ['people::Order'] }),
    expect.objectContaining({ name: 'Ordering', elementImports: ['people::Order'] }),
    expect.objectContaining({ id: 'link', memberEnds: [expect.objectContaining({ type: 'people::Order' }), expect.anything()] }),
    // The actor of the same name isn't the class.
    expect.objectContaining({ memberEnds: [{ type: 'Order' }, { type: 'Place' }] }),
  ]));

  await expect(text('sales/Order.uml.yaml')).rejects.toMatchObject({ code: 'not-found' });
  const moved = await text('people/Order.uml.yaml');
  for (const comment of ['# All about orders', '# Why it is there', '# at most five']) expect(moved).toContain(comment);
  expect(events.map((e) => e.kind === 'raw-changed' && e.physicalPath.split('/')[0]).sort()).toEqual(['people', 'sales']);

  expect(await serviceService.moveEntity('people', 'Order', 'sales')).toEqual({ success: true, errors: [] });
  expect((await find('Order')).element).toEqual(before);
  expect(await text('sales/rest.uml.yaml')).toContain('realizations: [ Order ]');
});

it('does not move a class to where its name is taken', async () => {
  await memory.write(WS, pathOf('people/other.uml.yaml'), 'package: people\npackagedElements:\n  - { metaclass: Signal, name: Order }\n');
  await (storageRegistry.getBackend() as UmlStorageBackend).reload(WS);
  const { success, errors: reasons } = await serviceService.moveEntity('sales', 'Order', 'people');
  expect(success).toBe(false);
  expect(reasons[0]).toMatch(/doesn't fit there: people::Order is defined more than once/);
  expect(await text('sales/Order.uml.yaml')).toBe(ORDER);
});

it.each([
  ['Document', /Document can't be deleted: Order refers to it/],
  ['Payer', /Payer can't be deleted: component Shop refers to it/],
  ['Order', /relationship|component Shop and case Ordering refer to it|Refund/],
])('does not delete %s while something refers to it', async (name, reason) => {
  const result = await serviceService.deleteEntity('sales', name);
  expect(result).toEqual({ success: false, errors: [expect.stringMatching(reason)] });
  expect((await find(name)).package).toBe('sales');
});

it('deletes a class that nothing refers to', async () => {
  expect(await serviceService.deleteEntity('sales', 'Refund')).toEqual({ success: true, errors: [] });
  expect(await errors()).toEqual([]);
});

it('does not change the kind of an interface that something provides', async () => {
  const payer = (await serviceService.getEntitySchema('sales', 'Payer')) as Entity;
  expect(await serviceService.updateEntity('sales', { ...payer, kind: undefined }))
    .toEqual({ success: false, errors: ["Payer can't become a class: component Shop can't refer to a class. Change that first."] });
  const document = (await serviceService.getEntitySchema('sales', 'Refund')) as Entity;
  expect(await serviceService.updateEntity('sales', { ...document, kind: 'dataType' })).toMatchObject({ success: true });
});

it.each([['Address', 'Place'], ['Order', 'Purchase']])('follows the new name of %s everywhere', async (name, to) => {
  const entity = (await serviceService.getEntitySchema('sales', name)) as Entity;
  const path = pathOf(`sales/${name}.model.yaml`);
  const backend = storageRegistry.getBackend();
  const doc = JSON.parse(String(await backend.read(WS, path)));
  expect(doc.entities[0].uuid).toBe(entity.uuid);
  doc.entities[0].name = to + 'd';
  await backend.write(WS, path, JSON.stringify(doc));
  expect(await errors()).toEqual([]);
  expect((await readUmlModel()).model.packages.find((p) => p.path === 'sales')!.packagedElements.map((e) => e.name)).toContain(`${to}d`);
});

it('saves an event with a payload that has no descriptions', async () => {
  const event = await eventService.create({ name: 'Sent', ownerRef: ID, payload: [{ name: 'orderId', type: 'string' }] } as never);
  if ('errors' in event) throw new Error('not created');
  await eventService.update(event.uuid, { ...event, description: 'Gone', payload: [{ name: 'orderId', type: 'string' }, { name: 'at', type: 'date' }] } as never);
  const sent = (await find('Order')).element.nestedClassifiers!.find((n) => n.name === 'Sent')!;
  expect(sent).toMatchObject({ description: 'Gone', ownedAttributes: [{ name: 'orderId' }, { name: 'at' }] });
});
