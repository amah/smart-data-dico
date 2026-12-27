import { config } from '../../kernel/config.js';
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import { addFavorite, addRecent, listBookmarks, removeFavorite } from '../bookmarkService.js';

jest.mock('../../utils/logger');
const mockFiles = new Map<string, string>();
jest.mock('../../utils/appDir', () => ({
  readAppFile: (name: string) => { const text = mockFiles.get(name); return text === undefined ? undefined : JSON.parse(text); },
  writeAppFile: (name: string, value: unknown) => { mockFiles.set(name, JSON.stringify(value)); },
}));

const model = (order: string, more = '') => `
package: sales/web
id: pkg
packagedElements:
  - metaclass: Class
    id: order
    name: ${order}
    ownedOperations: [{ id: pay, name: pay, method: [{ metaclass: OpaqueAction, body: x }] }]
    ownedBehaviors: [{ metaclass: StateMachine, id: life, name: life, subvertices: [{ metaclass: State, name: open }] }]
${more}`;
const LINE = '  - { metaclass: Class, id: line, name: Line }\n';

async function open(text: string) {
  const memory = new InMemoryStorageBackend();
  const files = { 'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', 'sales/web/package.uml.yaml': text };
  for (const [path, content] of Object.entries(files)) await memory.write(wsId('dictionaries'), pathOf(path), content, { createParents: true });
  storageRegistry.setBackend(new UmlStorageBackend(memory));
}

const before = config.dataDir;
beforeEach(() => mockFiles.clear());
afterEach(() => { storageRegistry.reset(); config.dataDir = before; });

it('keeps a favorite through a new name, and says when it is gone', async () => {
  await open(model('Order', LINE));
  // An address names only the outermost package.
  await addFavorite('ann', { kind: 'class', package: 'sales', name: 'Order' });
  await addFavorite('ann', { kind: 'class', package: 'sales/web', name: 'Line' });
  await addFavorite('ann', { kind: 'state-machine', id: 'life' });
  const { favorites } = await addFavorite('ann', { kind: 'class', package: 'sales/web', name: 'Order' });
  expect(favorites.map((f) => f.key)).toEqual(['class:order', 'class:line', 'state-machine:life']);

  await open(model('Purchase'));
  const later = (await listBookmarks('ann')).favorites;
  expect(later).toEqual([
    { key: 'class:order', kind: 'class', name: 'Purchase', package: 'sales/web' },
    { key: 'class:line', kind: 'class', name: 'Line', package: 'sales/web', missing: true },
    { key: 'state-machine:life', kind: 'state-machine', name: 'life', package: 'sales/web', owner: 'Purchase', id: 'life' },
  ]);
  expect((await removeFavorite('ann', 'class:line')).favorites).toHaveLength(2);
});

it('separates users and projects', async () => {
  await open(model('Order'));
  await addFavorite('ann', { kind: 'package', package: 'sales/web' });
  expect((await listBookmarks('bob')).favorites).toEqual([]);
  config.dataDir = `${before}-other`;
  expect((await listBookmarks('ann')).favorites).toEqual([]);
});

it('puts what was looked at last first, once, and leaves out what is gone', async () => {
  await open(model('Order', LINE));
  await addRecent('ann', { kind: 'class', package: 'sales', name: 'Line' });
  await addRecent('ann', { kind: 'activity', id: 'pay' });
  const { recent } = await addRecent('ann', { kind: 'class', package: 'sales', name: 'Line' });
  expect(recent.map((r) => r.name)).toEqual(['Line', 'pay']);
  expect((await addRecent('ann', { kind: 'activity', id: 'nothing' })).recent).toHaveLength(2);
  await open(model('Order'));
  expect((await listBookmarks('ann')).recent.map((r) => r.name)).toEqual(['pay']);
});

it('refuses what is not in the model, and keeps pages with their package', async () => {
  await open(model('Order'));
  await expect(addFavorite('ann', { kind: 'package', package: 'nope' })).rejects.toMatchObject({ status: 404 });
  await addFavorite('ann', { kind: 'page', address: '/flat/attributes?package=sales', name: 'Attributes in sales' });
  await expect(addFavorite('ann', { kind: 'page', address: '/diagram/nope?view=sequence', name: 'x' })).rejects.toMatchObject({ status: 404 });
  expect((await listBookmarks('ann')).favorites[0]).toMatchObject({ key: 'page:/flat/attributes?package=sales', name: 'Attributes in sales' });
});
