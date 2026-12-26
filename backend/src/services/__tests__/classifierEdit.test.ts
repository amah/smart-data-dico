/** Editing what a class is, and its values under each stereotype, on the UML model itself. */
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import type { UmlClassifier } from '../../uml/types.js';
import { listStereotypeDefinitions, saveClassifier } from '../classifierEditService.js';
import { serviceService } from '../serviceService.js';
import { readUmlModel } from '../umlModelService.js';

jest.mock('../../utils/logger');

const WS = wsId('dictionaries');
const id = (n: number) => `${n}1111111-1111-4111-8111-111111111111`;
const PROFILE = `profile: shop
stereotypes:
  - { name: Base, isAbstract: true, extends: Classifier, ownedAttributes: [{ name: owner, type: String }] }
  - { name: Stored, generalizations: [Base], showInDiagrams: false, ownedAttributes: [{ name: level, type: Level, multiplicity: 0..1 }] }
  - { name: Free, extends: Class }
ownedTypes:
  - { metaclass: Enumeration, name: Level, ownedLiterals: [low, high] }
`;
const SALES = `package: sales
packagedElements:
  # Kept
  - metaclass: Class
    id: ${id(1)}
    name: Order # and this
    appliedStereotypes:
      persistence::Table: { name: orders, schema: shop }
      dico::Preserved: { old: 1 }
  - { metaclass: Class, id: ${id(2)}, name: Document }
  - { metaclass: Interface, id: ${id(3)}, name: Payable }
`;

let memory: InMemoryStorageBackend;
beforeEach(async () => {
  memory = new InMemoryStorageBackend();
  const files = { 'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', 'sales/package.uml.yaml': SALES, '.dico/profiles/shop.profile.yaml': PROFILE };
  for (const [path, text] of Object.entries(files)) await memory.write(WS, pathOf(path), text, { createParents: true });
  storageRegistry.setBackend(new UmlStorageBackend(memory));
});
afterEach(() => storageRegistry.reset());

const find = async (n: number) => (await readUmlModel()).classifiers.find((c) => c.element.id === id(n))!.element as UmlClassifier;
const text = async (path: string) => String(await memory.read(WS, pathOf(path)));

it('lists what can be applied, with inherited properties, types and allowed values', async () => {
  const { canEdit, freeKey, stereotypes } = await listStereotypeDefinitions();
  expect([canEdit, freeKey]).toEqual([true, 'custom::ClassifierData']);
  const by = (key: string) => stereotypes.find((s) => s.key === key);
  expect(by('shop::Base')).toBeUndefined(); // abstract
  expect(by('dico::Preserved')).toBeUndefined();
  expect(by('shop::Stored')).toMatchObject({ metaclasses: ['Class', 'Interface', 'DataType', 'Enumeration', 'Association'], showInDiagrams: false, isLibrary: false, properties: [{ name: 'owner' }, { name: 'level', values: ['low', 'high'] }] });
  expect(by('persistence::Table')).toMatchObject({ isLibrary: true, showInDiagrams: false, properties: [{ name: 'name' }, { name: 'schema' }] });
  expect(by('persistence::MappedClass')!.properties.find((p) => p.name === 'inheritanceStrategy')).toMatchObject({ label: 'Inheritance strategy', values: ['SINGLE_TABLE', 'JOINED', 'TABLE_PER_CLASS'] });
  expect(by('validation::Text')!.metaclasses).toEqual(['DataType', 'Property']);
});

it('changes only what is sent, and keeps comments and the rest', async () => {
  await saveClassifier(id(1), {
    isAbstract: true, generalizations: [id(2)], interfaceRealizations: [id(3)],
    appliedStereotypes: { 'persistence::Table': { schema: null }, 'shop::Stored': { level: 'high' }, 'persistence::MappedClass': { embeddable: true }, 'custom::ClassifierData': { color: 'red' } },
  });
  expect(await find(1)).toMatchObject({
    isAbstract: true, generalizations: ['Document'], interfaceRealizations: ['Payable'],
    appliedStereotypes: {
      'persistence::Table': { name: 'orders' }, 'dico::Preserved': { old: 1 }, 'shop::Stored': { level: 'high' },
      'persistence::MappedClass': { embeddable: true }, 'custom::ClassifierData': { color: 'red' }, 'governance::Lifecycle': { updatedAt: expect.any(String) },
    },
  });
  expect((await find(1)).appliedStereotypes!['persistence::Table']).toEqual({ name: 'orders' });
  const saved = await text('sales/package.uml.yaml');
  expect(saved).toContain('# Kept');
  expect(saved).toContain('# and this');
  expect((await listStereotypeDefinitions()).stereotypes.find((s) => s.isFree)?.properties).toMatchObject([{ name: 'color', type: 'String' }]);

  // The pages that use the earlier names see the same.
  const entity = (await serviceService.getEntitySchema('sales', 'Order'))!;
  expect(entity.metadata).toEqual(expect.arrayContaining([{ name: 'physical.tableName', value: 'orders' }, { name: 'orm.embeddable', value: true }, { name: 'color', value: 'red' }]));

  await saveClassifier(id(1), { appliedStereotypes: { 'persistence::Table': null, 'custom::ClassifierData': { color: null } }, generalizations: [] });
  const after = await find(1);
  expect(Object.keys(after.appliedStereotypes!)).toEqual(expect.not.arrayContaining(['persistence::Table', 'custom::ClassifierData']));
  expect(after.generalizations).toBeUndefined();
});

it.each([
  [{ appliedStereotypes: { 'shop::Stored': { level: 'middle' } } }, 'level must be one of low, high'],
  [{ appliedStereotypes: { 'persistence::Table': { name: 5 } } }, 'name must be text'],
  [{ appliedStereotypes: { 'persistence::Table': { tabelName: 'x' } } }, 'has no property tabelName'],
  [{ appliedStereotypes: { 'shop::Base': {} } }, 'no stereotype shop::Base'],
  [{ appliedStereotypes: { 'dico::View': {} } }, 'no stereotype dico::View'],
  [{ metaclass: 'Interface', appliedStereotypes: { 'shop::Free': {} } }, "isn't meant for an interface"],
  [{ generalizations: [id(3)] }, "isn't of the right kind"],
  [{ generalizations: [id(1)] }, 'would extend itself'],
  [{ name: 'New' }, "name can't be changed here"],
  [{ ownedLiterals: [{ name: 'A' }, { name: 'A ' }] }, 'Two literals are called A'],
])('refuses %j', async (patch, message) => {
  const before = await text('sales/package.uml.yaml');
  await expect(saveClassifier(id(1), patch as never)).rejects.toThrow(message);
  expect(await text('sales/package.uml.yaml')).toBe(before);
});

it('refuses a supertype that extends the class', async () => {
  await saveClassifier(id(2), { generalizations: [id(1)] });
  await expect(saveClassifier(id(1), { generalizations: [id(2)] })).rejects.toThrow('would extend itself');
});
