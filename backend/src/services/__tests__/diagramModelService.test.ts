import express from 'express';
import request from 'supertest';
import visualizationRoutes from '../../routes/visualization.routes.js';
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import { umlToDictionary } from '../../uml/convert.js';

jest.mock('../../utils/logger');

const WS = wsId('dictionaries');
const UML: Record<string, string> = {
  'dico.config.json': JSON.stringify({ format: 'uml', hideRules: [{ match: 'entityName', pattern: 'Tmp*' }] }),
  'model.uml.yaml': 'model: shop\nprofileApplications: [ddd]\n',
  'sales/package.uml.yaml': `
package: sales
packagedElements:
  - metaclass: Class
    id: order
    name: Order
    appliedStereotypes: { ddd::AggregateRoot: {} }
    generalizations: [Document]
    ownedAttributes:
      - { id: a1, name: id, type: UUID, isID: true }
      - { id: a2, name: status, type: OrderStatus }
    nestedClassifiers:
      - { metaclass: Enumeration, id: status, name: OrderStatus, ownedLiterals: [OPEN] }
      - { metaclass: Signal, id: closed, name: order.closed }
    ownedOperations:
      - id: close
        name: close
        method:
          - { metaclass: SendSignalAction, signal: order.closed }
          - metaclass: ConditionalNode
            test: paid
            then: [{ metaclass: CallOperationAction, operation: refund }]
      - { id: refund, name: refund, method: [{ metaclass: AcceptEventAction, event: 3 days }] }
    ownedBehaviors:
      - metaclass: StateMachine
        id: life
        name: life
        subvertices: [{ metaclass: Pseudostate, kind: initial, name: initial }, { metaclass: State, name: OPEN }, { metaclass: FinalState, name: CLOSED }]
        transitions: [{ source: initial, target: OPEN }, { id: t1, source: OPEN, target: CLOSED, trigger: close, effect: [close] }]
  - { metaclass: Class, id: doc, name: Document, isAbstract: true }
  - { metaclass: Class, id: line, name: Line }
  - { metaclass: Class, id: far, name: Unrelated }
  - { metaclass: DataType, id: money, name: Money }
  - { metaclass: Class, id: price, name: Price, ownedAttributes: [{ id: a3, name: amount, type: Money, aggregation: composite }] }
  - { metaclass: Class, id: tmp, name: TmpOrder }
  - { metaclass: Class, id: flagged, name: Waste, appliedStereotypes: { dico::View: { hidden: true } } }
  - metaclass: Association
    id: lines
    memberEnds: [{ name: lines, type: Line, multiplicity: "1..*", aggregation: composite }, { name: order, type: Order }]
`,
  'party/package.uml.yaml': `
package: party
packagedElements:
  - { metaclass: Class, id: customer, name: Customer }
  - metaclass: Association
    id: buys
    memberEnds: [{ name: customer, type: Customer }, { type: sales::Order, multiplicity: "*" }]
`,
};

const app = express().use(visualizationRoutes);
const diagram = (query: Record<string, string> = {}) => request(app).get('/api/uml/diagram').query(query);
const namesOf = (body: { data: { classifiers: Array<{ name: string }> } }) => body.data.classifiers.map((c) => c.name).sort();

async function open(files: Record<string, string>): Promise<void> {
  const memory = new InMemoryStorageBackend();
  for (const [path, text] of Object.entries(files)) await memory.write(WS, pathOf(path), text, { createParents: true });
  storageRegistry.setBackend(new UmlStorageBackend(memory));
}
afterEach(() => storageRegistry.reset());

const earlier = () => Object.fromEntries(umlToDictionary(new Map(Object.entries(UML))).files);

describe.each([['a UML project', () => UML], ['a project in the earlier format', earlier]])('the diagram of %s', (_, files) => {
  beforeEach(() => open(files()));

  it('has the whole model, without what is hidden', async () => {
    const { body } = await diagram();
    expect(body.data.packages.sort()).toEqual(['party', 'sales']);
    expect(namesOf(body)).toEqual(expect.arrayContaining(['Customer', 'Document', 'Line', 'Order', 'Unrelated']));
    expect(namesOf(body)).not.toContain('TmpOrder');
    expect(namesOf(body)).not.toContain('Waste');
    expect(body.data.associations.map((a: { id: string }) => a.id).sort()).toEqual(['buys', 'lines']);
  });

  it('has the packages and what they need from each other', async () => {
    const { data } = (await request(app).get('/api/uml/packages')).body;
    const sales = data.packages.find((p: { path: string }) => p.path === 'sales');
    expect(sales.classifiers).toContainEqual({ id: 'order', name: 'Order' });
    expect(sales.classifiers.map((c: { name: string }) => c.name)).not.toContain('Waste');
    expect(data.dependencies).toEqual([
      { from: 'party', to: 'sales', count: 1, uses: [{ kind: 'association', from: 'Customer', to: 'Order' }] },
    ]);
  });

  it('says what names refer to', async () => {
    const { body } = await diagram({ package: 'sales' });
    const order = body.data.classifiers.find((c: { name: string }) => c.name === 'Order');
    expect(order).toMatchObject({ id: 'order', package: 'sales', stereotypes: ['aggregate-root'], generalizations: [{ name: 'Document', id: 'doc' }] });
    const [association] = body.data.associations;
    expect(association.memberEnds).toMatchObject([
      { name: 'lines', type: { name: 'Line', id: 'line' }, multiplicity: '1..*', aggregation: 'composite' },
      { name: 'order', type: { name: 'Order', id: 'order' } },
    ]);
  });

  it('says which operations and signals behaviours use', async () => {
    const order = (await diagram({ package: 'sales' })).body.data.classifiers.find((c: { name: string }) => c.name === 'Order');
    const [close, refund] = ['close', 'refund'].map((id) => order.ownedOperations.find((o: { id: string }) => o.id === id));
    expect(close.method).toMatchObject([
      { metaclass: 'SendSignalAction', signal: { name: 'order.closed', id: 'closed', owner: 'Order' } },
      { metaclass: 'ConditionalNode', test: 'paid', then: [{ metaclass: 'CallOperationAction', operation: { name: 'refund', id: 'refund', owner: 'Order' } }] },
    ]);
    expect(refund.method).toEqual([{ metaclass: 'AcceptEventAction', event: '3 days' }]);
    expect(order.ownedBehaviors).toMatchObject([{ id: 'life', name: 'life' }]);
    expect(order.ownedBehaviors[0].transitions).toContainEqual(expect.objectContaining({ id: 't1', effect: [expect.objectContaining({ id: 'close', name: 'close' })] }));
  });

  it('of one package has nothing of the others', async () => {
    const { body } = await diagram({ package: 'sales' });
    expect(body.data.packages).toEqual(['sales']);
    expect(namesOf(body)).not.toContain('Customer');
    expect(body.data.associations.map((a: { id: string }) => a.id)).toEqual(['lines']);
  });

  it('of one package has what is in the packages inside it', async () => {
    await open({ ...UML, 'sales/billing/package.uml.yaml': 'package: sales/billing\npackagedElements:\n  - { metaclass: Class, name: Invoice }\n', 'sales2/package.uml.yaml': 'package: sales2\npackagedElements:\n  - { metaclass: Class, name: Other }\n' });
    const { body } = await diagram({ package: 'sales' });
    expect(body.data.packages.sort()).toEqual(['sales', 'sales/billing']);
    expect(namesOf(body)).toContain('Invoice');
    expect(namesOf(body)).not.toContain('Other');
    expect(namesOf((await diagram({ package: 'sales/billing' })).body)).toEqual(['Invoice']);
  });

  it('of one class has its neighbours, from every package', async () => {
    const { body } = await diagram({ package: 'sales', classifier: 'Order' });
    expect(namesOf(body)).toEqual(expect.arrayContaining(['Customer', 'Document', 'Line', 'Order']));
    expect(namesOf(body)).not.toContain('Unrelated');
    expect(body.data.packages.sort()).toEqual(['party', 'sales']);
    expect(body.data.associations).toHaveLength(2);
  });

  it('can be asked for a hidden class', async () => {
    expect(namesOf((await diagram({ package: 'sales', classifier: 'Waste' })).body)).toEqual(['Waste']);
  });

  it('tells everything about one class and what refers to it', async () => {
    const detail = async (name: string) => (await request(app).get('/api/uml/classifier').query({ package: 'sales', name })).body.data;
    const order = await detail('Order');
    expect(order.classifier).toMatchObject({ id: 'order', ownedAttributes: [{ name: 'id', isID: true }, { name: 'status', type: { metaclass: 'Enumeration', owner: 'Order' } }] });
    expect(order.associations.map((a: { id: string; package: string }) => [a.id, a.package]).sort()).toEqual([['buys', 'party'], ['lines', 'sales']]);
    expect((await detail('Document')).specializations).toMatchObject([{ name: 'Order', id: 'order', package: 'sales' }]);
    expect((await detail('Money')).usedBy).toMatchObject([{ classifier: { name: 'Price' }, attribute: 'amount' }]);
    expect((await request(app).get('/api/uml/classifier').query({ package: 'sales', name: 'Nothing' })).status).toBe(404);
  });

  it('is not found for unknown names', async () => {
    expect((await diagram({ package: 'nowhere' })).status).toBe(404);
    expect((await diagram({ package: 'sales', classifier: 'Nothing' })).status).toBe(404);
  });
});
