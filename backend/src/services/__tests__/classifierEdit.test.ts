/** Editing what a class is, and its values under each stereotype, on the UML model itself. */
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import type { UmlClassifier } from '../../uml/types.js';
import { listStereotypeDefinitions, saveClassifier, saveStereotypes } from '../classifierEditService.js';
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
  const { canEdit, freeKeys, stereotypes } = await listStereotypeDefinitions();
  expect([canEdit, freeKeys]).toEqual([true, { classifier: 'custom::ClassifierData', property: 'custom::PropertyData', association: 'custom::AssociationData' }]);
  const by = (key: string) => stereotypes.find((s) => s.key === key);
  expect(by('shop::Base')).toBeUndefined(); // abstract
  expect(by('dico::Preserved')).toBeUndefined();
  expect(by('persistence::AssociationKey')!.metaclasses).toEqual([]); // edited with the association's end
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
  [{ appliedStereotypes: { 'dico::View': {} } }, 'is written by the app'],
  [{ metaclass: 'Interface', appliedStereotypes: { 'shop::Free': {} } }, "isn't meant for an interface"],
  [{ generalizations: [id(3)] }, "isn't of the right kind"],
  [{ generalizations: [id(1)] }, 'would extend itself'],
  [{ name: 'New' }, "name can't be changed here"],
  [{ ownedLiterals: [{ name: 'A' }, { name: 'A ' }] }, 'Two literals are called A'],
  [{ ownedLiterals: [{ name: 'A' }] }, 'Only an enumeration can have them'],
  [{ metaclass: 'Enumeration', ownedLiterals: [{ name: 'A', description: 5 }] }, 'must be text'],
  [{ metaclass: 'DataType', interfaceRealizations: [id(3)] }, 'Only a class can realize interfaces'],
  [{ appliedStereotypes: { 'custom::ClassifierData': { 'physical.tableName': 'x' } } }, 'belongs to the stereotype Table'],
  [{ appliedStereotypes: { 'shop::Stored': {}, 'custom::ClassifierData': { level: 'x' } } }, 'belongs to the stereotype Stored'],
  [{ appliedStereotypes: { 'custom::ClassifierData': { 'system.hidden': 'true' } } }, 'The app uses system.hidden itself'],
  [{ appliedStereotypes: { 'custom::ClassifierData': { ' ': 'x' } } }, 'Every value needs a name'],
  [{ appliedStereotypes: { 'dico::Preserved': null } }, 'is written by the app'],
])('refuses %j', async (patch, message) => {
  const before = await text('sales/package.uml.yaml');
  await expect(saveClassifier(id(1), patch as never)).rejects.toThrow(message);
  expect(await text('sales/package.uml.yaml')).toBe(before);
});

it('refuses a kind that a subclass, or its own supertype, does not have', async () => {
  await saveClassifier(id(1), { generalizations: [id(2)] });
  await expect(saveClassifier(id(2), { metaclass: 'Interface' })).rejects.toThrow("Order can't refer to an interface");
  await expect(saveClassifier(id(1), { metaclass: 'Interface' })).rejects.toThrow('one is an interface and the other a class');
  await saveClassifier(id(1), { metaclass: 'Interface', generalizations: [] });
});

it('does not apply a stereotype only to remove a value from it', async () => {
  await saveClassifier(id(2), { appliedStereotypes: { 'persistence::Table': { name: null } } });
  expect((await find(2)).appliedStereotypes).not.toHaveProperty(['persistence::Table']);
});

it('refuses a supertype that extends the class', async () => {
  await saveClassifier(id(2), { generalizations: [id(1)] });
  await expect(saveClassifier(id(1), { generalizations: [id(2)] })).rejects.toThrow('would extend itself');
});

describe('an attribute and an association', () => {
  beforeEach(async () => {
    await memory.write(WS, pathOf('sales/more.uml.yaml'), `package: sales
packagedElements:
  - metaclass: Class
    id: ${id(4)}
    name: Line
    ownedAttributes:
      - { id: ${id(5)}, name: price, type: Real } # in euros
      - { id: ${id(6)}, name: note, type: String, appliedStereotypes: { validation::Text: { maxLength: 9 }, dico::View: { label: Note } } }
  - metaclass: Association
    id: ${id(7)}
    memberEnds: [{ name: order, type: Order }, { name: lines, type: Line, multiplicity: "*" }]
    appliedStereotypes:
`, { createParents: true });
    storageRegistry.setBackend(new UmlStorageBackend(memory));
  });

  it('get values under each stereotype, and leave the rest', async () => {
    await saveStereotypes(id(5), { appliedStereotypes: { 'persistence::Column': { name: 'unit_price', nullable: false }, 'custom::PropertyData': { team: 'blue' } } });
    await saveStereotypes(id(6), { appliedStereotypes: { 'validation::Text': null } });
    // Written with nothing behind `appliedStereotypes:`.
    await saveStereotypes(id(7), { appliedStereotypes: { 'persistence::MappedAssociation': { fetch: 'LAZY', cascade: ['PERSIST', 'MERGE'] } } });
    const saved = await text('sales/more.uml.yaml');
    expect(saved).toContain('# in euros');
    const line = await find(4);
    expect(line.ownedAttributes!.map((a) => a.appliedStereotypes)).toEqual([
      { 'persistence::Column': { name: 'unit_price', nullable: false }, 'custom::PropertyData': { team: 'blue' } }, { 'dico::View': { label: 'Note' } },
    ]);
    expect(line.appliedStereotypes!['governance::Lifecycle'].updatedAt).toBeTruthy();
    const { model } = await readUmlModel();
    expect(model.packages[0].packagedElements.find((e) => e.id === id(7))!.appliedStereotypes).toEqual({ 'persistence::MappedAssociation': { fetch: 'LAZY', cascade: ['PERSIST', 'MERGE'] } });
    expect(model.profiles.find((p) => p.name === 'custom')!.stereotypes).toMatchObject([{ name: 'PropertyData', extends: 'Property' }]);
  });

  it('are refused what isn\'t meant for them, and anything else', async () => {
    await expect(saveStereotypes(id(5), { appliedStereotypes: { 'persistence::Table': {} } })).rejects.toThrow("isn't meant for an attribute. Remove it.");
    await expect(saveStereotypes(id(7), { appliedStereotypes: { 'persistence::MappedAssociation': { fetch: 'SOON' } } })).rejects.toThrow('must be one of');
    await expect(saveStereotypes(id(6), { appliedStereotypes: { 'validation::Text': { minLength: -5 } } })).rejects.toThrow('must be 0 or more');
    await expect(saveStereotypes(id(6), { appliedStereotypes: { 'validation::AllowedValues': { values: [1] } } })).rejects.toThrow('each item is text');
    await expect(saveStereotypes(id(6), { appliedStereotypes: { 'validation::AllowedValues': { values: [] } } })).rejects.toThrow('at least 1');
    await expect(saveStereotypes(id(5), { name: 'x' } as never)).rejects.toThrow('nothing else');
    await expect(saveStereotypes(id(9), { appliedStereotypes: {} })).rejects.toMatchObject({ status: 404 });
  });
});
