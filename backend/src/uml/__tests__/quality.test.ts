import { ModelReader } from '../reader.js';
import type { PackagedElement, UmlModel } from '../types.js';
import { qualityOf } from '../quality.js';

const modelOf = (packages: Record<string, PackagedElement[]>): UmlModel => ({
  name: 'm', profileApplications: [], packagedElements: [], profiles: [], settings: {},
  packages: Object.entries(packages).map(([path, packagedElements]) => ({ id: `pkg-${path}`, path, packagedElements })),
});
const cls = (name: string, more: object = {}): PackagedElement => ({ metaclass: 'Class', id: name, name, description: 'Said', ...more } as PackagedElement);
const report = (packages: Record<string, PackagedElement[]>, only?: string) => qualityOf(new ModelReader(modelOf(packages)), only);
const said = (r: ReturnType<typeof report>) => r.findings.map((f) => `${f.severity}: ${f.element?.name ?? f.at} ${f.message}`);

describe('quality of a UML model', () => {
  it('has nothing to say about a complete model', () => {
    const r = report({ sales: [
      cls('Order', { ownedAttributes: [{ name: 'customer', type: 'Customer', description: 'Who' }] }), cls('Customer'),
      { metaclass: 'Actor', id: 'a', name: 'Buyer', description: 'Buys' },
      { metaclass: 'UseCase', id: 'u', name: 'Buy', description: 'Buying' },
      { metaclass: 'Association', id: 'l', memberEnds: [{ type: 'Buyer' }, { type: 'Buy' }] },
      { metaclass: 'Component', id: 'c', name: 'Shop', description: 'Sells', realizations: ['Order'] },
      { metaclass: 'Artifact', id: 'j', name: 'shop.jar', description: 'Built', manifestations: ['Shop'] },
      { metaclass: 'Node', id: 'n', name: 'server', description: 'Runs', deployments: ['shop.jar'] },
    ] });
    expect(said(r)).toEqual([]);
    expect(r).toMatchObject({ overall: 100, totalEntities: 7, totalAttributes: 1 });
  });

  it('says what is missing around the classes', () => {
    const r = report({ sales: [
      { metaclass: 'Actor', id: 'a', name: 'Buyer', description: 'x' }, { metaclass: 'UseCase', id: 'u', name: 'Buy' },
      { metaclass: 'Component', id: 'c', name: 'Shop', description: 'x' }, { metaclass: 'Artifact', id: 'j', name: 'shop.jar', description: 'x' },
      { metaclass: 'Node', id: 'n', name: 'server', description: 'x' },
    ] });
    expect(said(r)).toEqual([
      'advice: Buyer takes part in no use case',
      'advice: Buy has no description',
      'advice: Buy has no actor, and no other use case refers to it',
      'advice: Shop does not say which classes implement it',
      'advice: shop.jar does not say which components it contains',
      'advice: shop.jar is not installed on any node',
      'advice: server has nothing installed on it, and is not connected to another node',
    ]);
  });

  it('puts mistakes first, with the element they are in', () => {
    const r = report({ sales: [
      { metaclass: 'Class', id: 'o', name: 'Order', ownedAttributes: [{ id: 'x', name: 'total', type: 'Money' }] } as PackagedElement,
    ] });
    expect(r.findings[0]).toEqual({
      severity: 'error', message: "has type 'Money', which can't be found", package: 'sales', at: 'sales::Order::total',
      element: { uuid: 'o', name: 'Order', metaclass: 'Class' },
    });
    expect(said(r).slice(1)).toEqual([
      'advice: Order has no description', 'advice: Order has an attribute without a description: total', 'advice: Order is not linked to anything, and nothing uses it',
    ]);
    expect(r.packages[0].entities[0]).toMatchObject({ stereotypeCompliant: false, hasRelationships: false, descriptionFilled: false, attributeDescriptionRate: 0, score: 0 });
  });

  it('counts being used as a type, in a nested class too, but not referring to itself', () => {
    const r = report({ sales: [
      cls('Money'), cls('Order', { nestedClassifiers: [{ metaclass: 'Class', id: 'line', name: 'Line', ownedAttributes: [{ name: 'price', type: 'Money', description: 'x' }] }] }),
      cls('Tree', { ownedAttributes: [{ name: 'parent', type: 'Tree', description: 'x' }] }),
    ] });
    expect(r.packages[0].entities.map((e) => [e.name, e.hasRelationships])).toEqual([['Money', true], ['Order', true], ['Tree', false]]);
  });

  it('checks that the states of a machine can be reached', () => {
    const machine = (name: string, subvertices: object[], transitions: object[] = []) => ({ metaclass: 'StateMachine', id: name, name, subvertices, transitions });
    const r = report({ sales: [cls('Order', { ownedBehaviors: [
      machine('payment', [{ metaclass: 'Pseudostate', kind: 'initial', name: 'i' }, { metaclass: 'State', name: 'New' }, { metaclass: 'State', name: 'Lost' }], [{ source: 'i', target: 'New' }, { source: 'Lost', target: 'Lost' }]),
      machine('delivery', [{ metaclass: 'State', name: 'New' }]),
    ] }), cls('Customer', { generalizations: ['Order'] })] });
    expect(said(r)).toEqual([
      'advice: Order has state machine payment where no transition leads to Lost', 'advice: Order has state machine delivery without an initial state',
    ]);
  });

  it('can be about one package and those in it', () => {
    const packages = { sales: [cls('Order')], 'sales/old': [cls('Quote')], salesforce: [cls('Lead')] };
    expect(report(packages, 'sales').packages.map((p) => p.name)).toEqual(['sales', 'sales/old']);
    expect(said(report(packages, 'sales')).map((s) => s.split(' ')[1])).toEqual(['Order', 'Quote']);
  });

  it('leaves empty packages out of the overall score', () => {
    expect(report({ sales: [{ metaclass: 'Class', id: 'o', name: 'Order' } as PackagedElement], empty: [] }).overall).toBe(50);
  });
});
