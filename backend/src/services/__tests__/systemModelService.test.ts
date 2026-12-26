import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import { checkModel } from '../../uml/checkModel.js';
import { compareModels } from '../../uml/compare.js';
import { umlToDictionary } from '../../uml/convert.js';
import { modelToSearchDocs } from '../search/searchDocuments.js';
import { deleteSystemElement, readSystemModel, saveSystemElement, type SystemElementInput } from '../systemModelService.js';
import { readUmlModel } from '../umlModelService.js';

jest.mock('../../utils/logger');

const WS = wsId('dictionaries');
const MODEL = `package: sales
packagedElements:
  - { metaclass: Class, id: customer-class, name: Customer }
  - { metaclass: Class, id: order-class, name: Order }
  - { metaclass: Interface, id: api, name: OrderApi }
`;
const SYSTEM = `# who does what
package: sales
packagedElements:
  - { metaclass: Actor, id: customer, name: Customer } # not the class
  - metaclass: UseCase
    id: place
    name: PlaceOrder
    subjects: [Ordering]
    includes: [CheckStock]
    extensionPoints: [payment]
  - { metaclass: UseCase, id: check, name: CheckStock }
  - metaclass: UseCase
    id: voucher
    name: ApplyVoucher
    extends: [{ extendedCase: PlaceOrder, extensionPoint: payment, condition: has voucher }]
  - metaclass: Association
    id: takes-part
    memberEnds: [{ type: Customer }, { type: PlaceOrder }]
  - { metaclass: Component, id: ordering, name: Ordering, provided: [OrderApi], realizations: [Order] }
  - { metaclass: Artifact, id: jar, name: ordering.jar, manifestations: [Ordering] }
  - { metaclass: Node, id: app, name: app-server, deployments: [ordering.jar] }
  - { metaclass: Device, id: db, name: db-server }
  - { metaclass: CommunicationPath, id: path, memberEnds: [{ type: app-server }, { type: db-server }] }
`;

let memory: InMemoryStorageBackend;
let backend: UmlStorageBackend;
async function open(files: Record<string, string>) {
  memory = new InMemoryStorageBackend();
  for (const [path, text] of Object.entries(files)) await memory.write(WS, pathOf(path), text, { createParents: true });
  backend = new UmlStorageBackend(memory);
  storageRegistry.setBackend(backend);
}
const text = async (path: string): Promise<string> => String(await memory.read(WS, pathOf(path)));
const errors = async () => checkModel((await readUmlModel()).model).filter((p) => p.severity === 'error');
const find = async (name: string) => (await readSystemModel()).elements.find((e) => e.name === name);

beforeEach(() => open({ 'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', 'sales/package.uml.yaml': MODEL, 'sales/system.uml.yaml': SYSTEM }));
afterEach(() => storageRegistry.reset());

it('reads each element with what it refers to, and tells an actor from the class with its name', async () => {
  expect(await errors()).toEqual([]);
  const { elements, links, canHold } = await readSystemModel();
  expect(canHold).toBe(true);
  expect(elements).toHaveLength(8);
  expect(elements.find((e) => e.id === 'ordering')).toMatchObject({ provided: [{ id: 'api' }], realizations: [{ id: 'order-class' }] });
  expect(elements.find((e) => e.id === 'voucher')?.extends).toEqual([{ extendedCase: expect.objectContaining({ id: 'place' }), extensionPoint: 'payment', condition: 'has voucher' }]);
  expect(links.map((l) => l.memberEnds.map((end) => end.type?.id))).toEqual([['customer', 'place'], ['app', 'db']]);
  // The diagrams and tables of classes know nothing of it.
  expect((await readUmlModel()).associations).toEqual([]);
});

it('adds an element and its links to the file for its kind', async () => {
  const id = await saveSystemElement({ metaclass: 'UseCase', package: 'sales', name: ' Pay ', includes: ['check'], linked: ['customer'] });
  expect(await find('Pay')).toMatchObject({ id, includes: [{ name: 'CheckStock' }] });
  expect((await readSystemModel()).links.map((l) => l.memberEnds.map((end) => end.type?.name))).toContainEqual(['Customer', 'Pay']);
  expect(await text('sales/use-cases.uml.yaml')).toContain('includes: [ CheckStock ]');
  expect(await text('sales/system.uml.yaml')).toBe(SYSTEM);
  expect(await errors()).toEqual([]);
});

it('changes only what was edited, and follows a new name everywhere', async () => {
  await saveSystemElement({ id: 'place', metaclass: 'UseCase', package: 'sales', name: 'Buy', includes: ['check'], subjects: ['ordering'], extensionPoints: ['payment'] });
  // A line that changes gets the spacing the app writes.
  const spaces = (s: string) => s.replace(/(?<=[[{]) | (?=[\]}])/g, '');
  expect(spaces(await text('sales/system.uml.yaml'))).toBe(spaces(SYSTEM.replace(/PlaceOrder/g, 'Buy')));
  expect(await errors()).toEqual([]);
});

it('follows a class that gets a new name in the app', async () => {
  const path = [...(await backend.list(WS, pathOf('sales'))).map((e) => String(e.path))];
  for (const file of path) {
    const doc = JSON.parse(String(await backend.read(WS, pathOf(file)).catch(() => 'null')));
    const entity = doc?.entities?.find((e: { name: string }) => e.name === 'Order');
    if (!entity) continue;
    entity.name = 'Purchase';
    await backend.write(WS, pathOf(file), JSON.stringify(doc));
  }
  expect((await find('Ordering'))?.realizations).toMatchObject([{ name: 'Purchase', id: 'order-class' }]);
  expect(await text('sales/system.uml.yaml')).toBe(SYSTEM.replace('[OrderApi], realizations: [Order]', '[ OrderApi ], realizations: [ Purchase ]'));
});

it('removes an element with its links and what others say about it', async () => {
  await deleteSystemElement('place');
  await deleteSystemElement('jar');
  expect(await find('ApplyVoucher')).not.toHaveProperty('extends');
  expect(await find('app-server')).not.toHaveProperty('deployments');
  expect((await readSystemModel()).links.map((l) => l.id)).toEqual(['path']);
  expect(await errors()).toEqual([]);
});

it('replaces the links that were given, and keeps them when none were', async () => {
  const node = { id: 'app', metaclass: 'Node', package: 'sales', name: 'app-server', deployments: ['jar'] } as SystemElementInput;
  await saveSystemElement(node);
  expect((await readSystemModel()).links.map((l) => l.id)).toEqual(['takes-part', 'path']);
  await saveSystemElement({ ...node, linked: [] });
  expect((await readSystemModel()).links.map((l) => l.id)).toEqual(['takes-part']);
});

it.each([
  ['no name', { metaclass: 'Actor', name: ' ' }, 400],
  ['another kind', { metaclass: 'Class', name: 'X' }, 400],
  ['a name that is taken', { metaclass: 'Actor', name: 'Customer' }, 409],
  ['a package that is not there', { metaclass: 'Actor', name: 'X', package: 'nope' }, 404],
  ['something that is gone', { metaclass: 'Actor', name: 'X', id: 'nope' }, 404],
  ['a class as an interface', { metaclass: 'Component', name: 'X', provided: ['order-class'] }, 400],
  ['a circle of includes', { metaclass: 'UseCase', id: 'check', name: 'CheckStock', includes: ['place'] }, 400],
])('refuses %s, and writes nothing', async (_, input, status) => {
  await expect(saveSystemElement({ package: 'sales', ...input } as SystemElementInput)).rejects.toMatchObject({ status });
  expect(await text('sales/system.uml.yaml')).toBe(SYSTEM);
});

it('says that the earlier format has no room for them', async () => {
  await open({ 'dico.config.json': '{}', 'sales/package.yaml': 'name: sales\n' });
  expect(await readSystemModel()).toMatchObject({ elements: [], canHold: false });
  await expect(saveSystemElement({ metaclass: 'Actor', package: 'sales', name: 'X' })).rejects.toMatchObject({ status: 409 });
});

it('compares, finds and refuses to lose them', async () => {
  const before = await readUmlModel();
  await saveSystemElement({ id: 'ordering', metaclass: 'Component', package: 'sales', name: 'Shop', required: ['api'], realizations: ['order-class'] });
  const [sales] = compareModels(before, await readUmlModel());
  // What refers to it by its new name hasn't changed.
  expect(sales.children.map((c) => [c.name, c.properties.map((p) => p.name).sort()])).toEqual([['Shop', ['name', 'provided', 'required']]]);

  const docs = modelToSearchDocs(await readUmlModel());
  expect(docs.find((d) => d.name === 'PlaceOrder')).toMatchObject({ kind: 'use-case', route: '/diagram/sales?view=use-case&of=place' });

  const files = new Map([['dico.config.json', '{"format":"uml"}'], ['model.uml.yaml', 'model: m\n'], ['sales/a.uml.yaml', MODEL], ['sales/b.uml.yaml', SYSTEM]]);
  expect(umlToDictionary(files).losses).toContain('Actor Customer in sales');
});
