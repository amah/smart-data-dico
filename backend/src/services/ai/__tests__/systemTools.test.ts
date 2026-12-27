/** The AI tools for actors, use cases, components and nodes, over a real UML project in memory. */
import { storageRegistry } from '../../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../../storage/uml/UmlStorageBackend.js';
import { getAgentTool } from '../agentToolRegistry.js';
import { registerSystemAgentTools, SYSTEM_TOOLS } from '../systemTools.js';

jest.mock('../../../utils/logger');

const WS = wsId('dictionaries');
const SALES = `package: sales
packagedElements:
  - { metaclass: Class, id: customer-class, name: Customer }
  - { metaclass: Interface, id: api, name: OrderApi }
  - { metaclass: Actor, id: customer, name: Customer }
  - { metaclass: UseCase, id: place, name: Place an order, description: Buys, includes: [Sign in], extensionPoints: [payment] }
  - { metaclass: UseCase, id: sign-in, name: Sign in }
  - metaclass: Association
    memberEnds: [{ type: Customer }, { type: Place an order }]
  - { metaclass: Component, id: shop, name: Shop, provided: [OrderApi] }
`;
const OTHER = `package: ops
packagedElements:
  - { metaclass: Component, id: shop-2, name: Desk }
  - { metaclass: Actor, id: agent, name: Agent }
`;

async function open(files: Record<string, string>) {
  const memory = new InMemoryStorageBackend();
  for (const [path, text] of Object.entries(files)) await memory.write(WS, pathOf(path), text, { createParents: true });
  storageRegistry.setBackend(new UmlStorageBackend(memory));
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = async (name: string, args: object): Promise<any> => getAgentTool(name)!.execute(args, { dataDir: '' });
const get = async (query: string) => (await call('listSystemElements', { query })).elements[0];

beforeAll(registerSystemAgentTools);
beforeEach(() => open({ 'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', 'sales/package.uml.yaml': SALES, 'ops/package.uml.yaml': OTHER }));
afterEach(() => storageRegistry.reset());

it('gives each tool a category and a schema with the names of its inputs', () => {
  for (const { name, category, shape } of SYSTEM_TOOLS) {
    const tool = getAgentTool(name)!;
    expect(tool.category).toBe(category);
    expect(tool.jsonSchema).toMatchObject({ type: 'object' });
    expect(Object.keys(tool.jsonSchema.properties as object)).toEqual(Object.keys(shape));
  }
  expect(getAgentTool('createSystemElement')!.jsonSchema.required).toEqual(['packageName', 'metaclass', 'name']);
});

it('lists elements with names for what they refer to, and says when there are more', async () => {
  expect(await call('listSystemElements', { packageName: 'sales', metaclass: 'UseCase', query: 'BUYS' })).toEqual({
    success: true,
    total: 1,
    elements: [{
      metaclass: 'UseCase', name: 'Place an order', package: 'sales', description: 'Buys', includes: ['Sign in'], extensionPoints: ['payment'],
      linkedTo: ['Customer'], route: '/diagram/sales?view=use-case&of=place',
    }],
  });
  const first = await call('listSystemElements', { limit: 2 });
  expect(first).toMatchObject({ total: 6, note: expect.stringMatching(/first 2/) });
  expect(first.elements).toHaveLength(2);
});

it('creates elements that refer to others by name, also in another package', async () => {
  expect(await call('createSystemElement', {
    packageName: 'sales', metaclass: 'UseCase', name: 'Apply a voucher', subjects: ['ops/Desk'], linkedTo: ['Customer', 'Agent'],
    extends: [{ extendedCase: 'Place an order', extensionPoint: 'payment', condition: 'has one' }],
  })).toMatchObject({
    success: true,
    element: {
      subjects: ['ops/Desk'], linkedTo: ['Customer', 'ops/Agent'],
      extends: [{ extendedCase: 'Place an order', extensionPoint: 'payment', condition: 'has one' }],
    },
  });
  expect(await call('createSystemElement', { packageName: 'sales', metaclass: 'Artifact', name: 'shop.war', manifestations: ['Shop'] })).toMatchObject({ success: true });
  expect(await call('createSystemElement', { packageName: 'ops', metaclass: 'Node', name: 'Server', deployments: ['shop.war'] }))
    .toMatchObject({ success: true, element: { deployments: ['sales/shop.war'] } });
});

it('changes only what it is given, and keeps links and references when it renames', async () => {
  expect(await call('updateSystemElement', { packageName: 'sales', name: 'Place an order', newName: 'Order', description: 'Pays too' })).toMatchObject({
    success: true, element: { name: 'Order', description: 'Pays too', includes: ['Sign in'], extensionPoints: ['payment'], linkedTo: ['Customer'] },
  });
  const cleared = await call('updateSystemElement', { packageName: 'sales', name: 'Order', includes: [], linkedTo: [] });
  expect(cleared.success).toBe(true);
  expect(cleared.element).not.toHaveProperty('includes');
  expect(cleared.element).not.toHaveProperty('linkedTo');
  await call('updateSystemElement', { packageName: 'sales', name: 'Shop', newName: 'Web shop' });
  expect(await get('web shop')).toMatchObject({ provided: ['OrderApi'] });
});

it('deletes an element and the references to it', async () => {
  expect(await call('deleteSystemElement', { packageName: 'sales', name: 'Sign in' })).toEqual({ success: true, deleted: 'Sign in', metaclass: 'UseCase', package: 'sales' });
  expect(await get('Place an order')).not.toHaveProperty('includes');
});

it.each([
  ['createSystemElement', { packageName: 'nope', metaclass: 'Actor', name: 'A' }, /no package nope\. The project has .*sales/],
  ['createSystemElement', { packageName: 'sales', metaclass: 'Actor', name: 'Customer' }, /already has one called Customer/],
  ['createSystemElement', { packageName: 'sales', metaclass: 'Component', name: 'C', includes: ['Sign in'] }, /Component has no includes\. It can have .*provided/],
  ['createSystemElement', { packageName: 'sales', metaclass: 'Component', name: 'C', provided: ['Shop'] }, /provided: there is no interface "Shop"/],
  ['createSystemElement', { packageName: 'sales', metaclass: 'UseCase', name: 'U', extends: [{ extendedCase: 'Place an order', extensionPoint: 'x' }] }, /can't be saved/],
  ['updateSystemElement', { packageName: 'ops', name: 'Shop' }, /ops has no .*"Shop"/],
  ['deleteSystemElement', { packageName: 'sales', name: 'Nobody', metaclass: 'Actor' }, /sales has no Actor "Nobody"/],
])('%s explains why it refuses %j', async (name, args, reason) => {
  expect(await call(name, args)).toEqual({ success: false, error: expect.stringMatching(reason) });
});

it('does not guess between elements of the same name', async () => {
  await call('createSystemElement', { packageName: 'sales', metaclass: 'UseCase', name: 'Customer' });
  expect((await call('deleteSystemElement', { packageName: 'sales', name: 'Customer' })).error).toMatch(/Say which with metaclass: Actor, UseCase/);
  await call('createSystemElement', { packageName: 'sales', metaclass: 'Actor', name: 'Clerk' });
  await call('createSystemElement', { packageName: 'ops', metaclass: 'Actor', name: 'Clerk' });
  await open({ 'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', 'sales/package.uml.yaml': SALES, 'ops/package.uml.yaml': OTHER, 'c/package.uml.yaml': 'package: c\npackagedElements:\n  - { metaclass: Actor, id: x, name: Agent }\n' });
  expect((await call('createSystemElement', { packageName: 'sales', metaclass: 'UseCase', name: 'U', linkedTo: ['Agent'] })).error).toMatch(/ambiguous. Use one of: .*c\/Agent/);
});

it('says that the earlier format has no room for them', async () => {
  await open({ 'dico.config.json': '{}', 'sales/package.yaml': 'id: sales\nname: sales\n' });
  expect(await call('listSystemElements', {})).toMatchObject({ success: true, total: 0, note: expect.stringMatching(/earlier file format/) });
  expect(await call('createSystemElement', { packageName: 'sales', metaclass: 'Actor', name: 'A' })).toEqual({ success: false, error: expect.stringMatching(/Convert the project to UML/) });
});
