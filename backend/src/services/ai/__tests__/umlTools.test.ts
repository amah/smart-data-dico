/** The AI tools write and read UML structure, against real (in-memory) storage. */
import { InMemoryStorageBackend } from '../../../storage/memory/InMemoryStorageBackend.js';
import { storageRegistry } from '../../../storage/contract/StorageBackendToken.js';
import { wsId } from '../../../storage/contract/types.js';
import { LogicalProjection } from '../../../storage/projection/LogicalProjection.js';
import { registerProjection, resetProjectionRegistry } from '../../../storage/projection/ProjectionRegistry.js';
import {
  createEntityInputSchema, createEntityParameters, createRelationshipInputSchema, createRelationshipParameters,
  executeCreateEntity, executeCreateRelationship, executeUpdateEntity, executeUpdateRelationship,
  updateEntityInputSchema, updateEntityParameters,
  type CreateEntityInput, type CreateRelationshipInput,
} from '../../../controllers/aiMutationTools.js';
import { aggregationOf, multiplicityOf } from '../../../models/umlStructure.js';
import { serviceService } from '../../serviceService.js';
import { entityDetailsToMarkdown } from '../compactMarkdown.js';
import { describeEntityUml, describeStereotype } from '../umlTools.js';

jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() } }));
jest.mock('../../dicoConfigService', () => ({
  ...jest.requireActual('../../dicoConfigService'),
  listDerivedTypes: jest.fn().mockResolvedValue([]),
}));

const WS = wsId('dictionaries');
const STEREOTYPES = [
  {
    id: 'aggregate-root', name: 'Aggregate Root', appliesTo: 'entity', metaclass: 'Class', profile: 'ddd',
    metadataDefinitions: [{ name: 'bounded-context', type: 'string', required: true }, { name: 'invariants', type: 'rule' }],
  },
  { id: 'value-object', name: 'Value Object', appliesTo: 'entity', metaclass: 'Classifier', metadataDefinitions: [] },
] as never[];
const services = { serviceService, stereotypeService: { getAllStereotypes: async () => STEREOTYPES } };

const entity = (name: string, more: Partial<CreateEntityInput> = {}) =>
  executeCreateEntity({ packageName: 'sales', name, attributes: [], ...more }, services);
const update = (name: string, more: object) => executeUpdateEntity({ packageName: 'sales', name, ...more }, services);
const relate = (more: Partial<CreateRelationshipInput> = {}) => executeCreateRelationship({
  sourceEntityName: 'Order', targetEntityName: 'Line', sourceMultiplicity: '1', targetMultiplicity: '1..*', ...more,
}, services);
const saved = async (name: string, pkg = 'sales') => (await serviceService.getEntitySchema(pkg, name))!;
const ok = async (result: Promise<{ success: boolean; error?: string }>) => expect(await result).toMatchObject({ success: true });
const refused = async (result: Promise<{ success: boolean }>, why: RegExp) =>
  expect(await result).toEqual({ success: false, error: expect.stringMatching(why) });

beforeEach(() => {
  const backend = new InMemoryStorageBackend();
  backend.files.set(String(WS), new Map(['sales', 'crm', 'hr'].map((p) => [`${p}/package.yaml`, `name: ${p}\n`])));
  backend.dirs.set(String(WS), new Set(['']));
  storageRegistry.setBackend(backend);
  registerProjection(WS, new LogicalProjection(backend, WS));
});
afterEach(() => {
  storageRegistry.reset();
  resetProjectionRegistry();
});

describe('entities', () => {
  it('stores uuids for the names the AI gives', async () => {
    await ok(entity('Payable', { kind: 'interface' }));
    await ok(entity('Party', { isAbstract: true }));
    await ok(entity('Person', { extends: ['Party'], implements: ['Payable'] }));
    await ok(entity('Currency', { kind: 'enumeration', literals: [{ name: 'EUR' }] }));
    expect(await saved('Person')).toMatchObject({ extends: [(await saved('Party')).uuid], implements: [(await saved('Payable')).uuid] });
    expect(await saved('Party')).toMatchObject({ isAbstract: true });
    expect(await saved('Currency')).toMatchObject({ kind: 'enumeration', literals: [{ name: 'EUR' }] });
    expect(await saved('Person')).not.toHaveProperty('kind');
  });

  it('asks which one when two packages have the name, and prefers its own', async () => {
    for (const packageName of ['crm', 'hr']) await ok(entity('Party', { packageName }));
    await refused(entity('Person', { extends: ['Party'] }), /ambiguous.*crm\/Party, hr\/Party/);
    await ok(entity('Person', { extends: ['hr/Party'] }));
    expect(await describeEntityUml(await saved('Person'), 'sales', serviceService)).toMatchObject({ extends: ['hr/Party'] });
    await ok(entity('Employee', { packageName: 'hr', extends: ['Party'] }));
    expect(await describeEntityUml(await saved('Employee', 'hr'), 'hr', serviceService)).toMatchObject({ extends: ['Party'] });
  });

  it('refuses what is not valid UML, and saves nothing', async () => {
    await ok(entity('Payable', { kind: 'interface' }));
    await ok(entity('Party'));
    await refused(entity('A', { extends: ['Nobody'] }), /"Nobody" not found/);
    await refused(entity('A', { extends: ['Payable'] }), /can't extend Payable, which is of kind interface/);
    await refused(entity('A', { implements: ['Party'] }), /Party is not an interface/);
    await refused(entity('A', { extends: ['A'] }), /can't extend itself/);
    await refused(entity('A', { literals: [{ name: 'X' }] }), /Only an enumeration/);
    expect(await serviceService.getEntitySchema('sales', 'A')).toBeNull();
  });

  it('refuses an update that closes an inheritance loop or breaks a subtype', async () => {
    await ok(entity('A'));
    await ok(entity('B', { extends: ['A'] }));
    await ok(entity('C', { extends: ['B'] }));
    await refused(update('A', { extends: ['C'] }), /inherit from itself/);
    await refused(update('A', { kind: 'interface' }), /Can't change A to interface: B/);
    expect(await saved('A')).not.toHaveProperty('extends');
  });

  it('keeps what an update leaves out, attributes included', async () => {
    await ok(entity('Party'));
    await ok(entity('Person', {
      extends: ['Party'], stereotype: 'value-object', attributes: [{ name: 'name', type: 'string' }],
      metadata: [{ name: 'orm.extends', value: 'Party' }, { name: 'owner', value: 'crm' }],
    }));
    const before = await saved('Person');
    await ok(update('Person', { description: 'Someone' }));
    const { updatedAt: _a, description, ...after } = await saved('Person');
    const { updatedAt: _b, description: _d, ...rest } = before;
    expect(description).toBe('Someone');
    expect(after).toEqual(rest);

    await ok(update('Person', { extends: [] }));
    expect(await saved('Person')).not.toHaveProperty('extends');
    expect((await saved('Person')).metadata).toEqual([{ name: 'owner', value: 'crm' }]); // no orm.extends left behind
  });
});

describe('stereotypes', () => {
  it('needs the required tagged values, and takes them', async () => {
    const fits = { stereotype: 'Aggregate Root', metadata: [{ name: 'bounded-context', value: 'Sales' }] };
    await ok(entity('Order', fits));
    expect(await saved('Order')).toMatchObject({ stereotype: 'aggregate-root', metadata: fits.metadata }); // the id, not the label
    await ok(entity('Plain'));
    expect(await update('Plain', { stereotype: 'aggregate-root' })).toMatchObject({ success: true, summary: expect.stringContaining('needs bounded-context') });
  });

  it('refuses one meant for another kind', async () => {
    await refused(entity('Payable', { kind: 'interface', stereotype: 'aggregate-root' }), /applies to Class, but Payable is of kind interface/);
    await ok(entity('Color', { kind: 'enumeration', stereotype: 'value-object' }));
  });

  it('keeps the current one when an update names an unknown one', async () => {
    await ok(entity('Money', { stereotype: 'value-object' }));
    expect(await update('Money', { stereotype: 'nope' })).toMatchObject({ success: true, summary: expect.stringContaining('"nope" was ignored') });
    expect(await saved('Money')).toMatchObject({ stereotype: 'value-object' });
    await ok(update('Money', { stereotype: '' }));
    expect(await saved('Money')).not.toHaveProperty('stereotype');
  });

  it('lists what must be filled in', () => {
    expect(describeStereotype(STEREOTYPES[0])).toMatchObject({ metaclass: 'Class', profile: 'ddd', fields: ['bounded-context', 'invariants'], requiredFields: ['bounded-context'] });
  });
});

describe('relationships', () => {
  const ends = async () => (await serviceService.getPackageRelationships('sales'))[0].ends!;
  beforeEach(async () => {
    await ok(entity('Order'));
    await ok(entity('Line'));
  });

  it('writes multiplicities, roles and composition on the right ends', async () => {
    await ok(relate({ sourceRole: 'lines', targetRole: 'order', aggregation: 'composite' }));
    const [order, line] = await ends();
    expect(order).toMatchObject({ entity: (await saved('Order')).uuid, role: 'lines', multiplicity: '1', cardinality: 'one', aggregation: 'composite' });
    expect(line).toMatchObject({ role: 'order', multiplicity: '1..*', cardinality: 'many' });
    expect(aggregationOf(line)).toBe('none');
  });

  it('changes only what an update names', async () => {
    await ok(relate({ sourceRole: 'lines', aggregation: 'composite' }));
    const update = (more: object) => executeUpdateRelationship({ sourceEntityName: 'Order', targetEntityName: 'Line', ...more }, services);
    await ok(update({ targetMultiplicity: '0..5' }));
    expect(await ends()).toMatchObject([{ role: 'lines', multiplicity: '1', aggregation: 'composite' }, { multiplicity: '0..5' }]);
    await ok(update({ aggregation: 'none', sourceRole: '' }));
    expect((await ends()).map(aggregationOf)).toEqual(['none', 'none']);
    expect((await ends())[0].role).toBeUndefined();
    await ok(update({ targetCardinality: 'one' }));
    expect((await ends()).map(multiplicityOf)).toEqual(['1', '1']);
    await refused(update({ whole: 'target' }), /needs aggregation/);
  });

  it('refuses what is not valid UML', async () => {
    await refused(relate({ targetMultiplicity: '5..2' }), /"5\.\.2" is not valid/);
    await refused(relate({ targetMultiplicity: undefined }), /Give targetMultiplicity or targetCardinality/);
    await refused(relate({ aggregation: 'composite', whole: 'target' }), /at most one whole/);
    expect(await serviceService.getPackageRelationships('sales')).toEqual([]);
  });

  it('describes them from either side', async () => {
    await ok(relate({ sourceRole: 'lines', aggregation: 'composite' }));
    const order = await describeEntityUml(await saved('Order'), 'sales', serviceService);
    expect(order.relationships).toEqual([{ id: expect.any(String), to: 'Line', role: 'lines', multiplicity: '1..*', otherMultiplicity: '1', aggregation: 'composite', is: 'whole', stored: 'source' }]);
    const line = await describeEntityUml(await saved('Line'), 'sales', serviceService);
    expect(line.relationships).toEqual([{ id: expect.any(String), to: 'Order', multiplicity: '1', otherMultiplicity: '1..*', aggregation: 'composite', is: 'part', stored: 'target' }]);
    expect(entityDetailsToMarkdown({ name: 'Order', ...order })).not.toContain('relationshipId');
    const twice = { ...order, relationships: [order.relationships, order.relationships].flat() };
    expect(entityDetailsToMarkdown({ name: 'Order', ...twice })).toContain('relationshipId');
    expect(entityDetailsToMarkdown({ name: 'Order', ...order })).toContain('| `Line` | `lines` | `1..*` | `1` | whole (composite) | source | — |');
  });
});

it('offers both AI providers the same fields', () => {
  for (const [zod, json] of [
    [createEntityInputSchema, createEntityParameters], [updateEntityInputSchema, updateEntityParameters],
    [createRelationshipInputSchema, createRelationshipParameters],
  ] as const) {
    expect(Object.keys(json.properties).sort()).toEqual(Object.keys(zod.shape).sort());
    const required = Object.entries(zod.shape).filter(([, field]) => !(field as { isOptional(): boolean }).isOptional()).map(([key]) => key);
    expect([...json.required].sort()).toEqual(required.sort());
  }
});
