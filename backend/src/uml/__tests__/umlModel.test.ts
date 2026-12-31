import fs from 'fs';
import os from 'os';
import path from 'path';
import { writeProject } from '../../scripts/convertToUml.js';
import { checkModel } from '../checkModel.js';
import { umlToDictionary } from '../convert.js';
import type { ProjectFiles } from '../dictionaryFormat.js';
import { readUml } from '../umlFiles.js';

/** Written by hand, the way a person or an AI agent would. */
const project = (shop: string, profile = ''): ProjectFiles => new Map([
  ['dico.config.json', '{"format":"uml"}'],
  ['model.uml.yaml', 'model: demo\nprofileApplications: [ddd]\n'],
  ['shop/all.uml.yaml', `package: shop\npackagedElements:\n${shop}`],
  ...(profile ? [['.dico/profiles/retail.profile.yaml', profile] as [string, string]] : []),
]);
const messages = (files: ProjectFiles) => checkModel(readUml(files).model).map((p) => `${p.at} ${p.message}`);

describe('a UML model written by hand', () => {
  it('is accepted when it is right', () => {
    const files = project(`
  - metaclass: Class
    name: Order
    appliedStereotypes:
      retail::PricedAggregate: { currency: EUR, bounded-context: sales }
    ownedAttributes:
      - { name: total, type: Real, multiplicity: 1 }
      - { name: currency, type: Currency }
  - metaclass: Enumeration
    name: Currency
    ownedLiterals: [EUR, USD]
`, 'profile: retail\nimports: [ddd]\nstereotypes:\n  - name: PricedAggregate\n    generalizations: ["ddd::AggregateRoot"]\n    ownedAttributes: [{ name: currency, type: String, multiplicity: 1 }]\n');
    expect(messages(files)).toEqual([]);
    const order = readUml(files).model.packages[0].packagedElements[0];
    expect(order).toMatchObject({ ownedAttributes: [{ multiplicity: '1' }, { name: 'currency' }] });
  });

  it.each([
    ['an unknown type', '  - { metaclass: Class, name: A, ownedAttributes: [{ name: x, type: Nope }] }', "shop::A::x has type 'Nope'"],
    ['an unknown stereotype', '  - { metaclass: Class, name: A, appliedStereotypes: { "ddd::Nope": {} } }', "stereotype ddd::Nope, which doesn't exist"],
    ['a stereotype for something else', '  - { metaclass: Class, name: A, appliedStereotypes: { "persistence::Column": {} } }', 'is a Class, but stereotype persistence::Column is for Property'],
    ['an undefined tagged value', '  - { metaclass: Class, name: A, appliedStereotypes: { "persistence::Table": { nmae: a } } }', 'sets persistence::Table.nmae'],
    ['a missing inherited tagged value', '  - { metaclass: Class, name: A, appliedStereotypes: { "ddd::AggregateRoot": {} } }', 'needs a value for ddd::AggregateRoot.bounded-context'],
    ['a bad multiplicity', '  - { metaclass: Class, name: A, ownedAttributes: [{ name: x, type: String, multiplicity: "3..1" }] }', "multiplicity '3..1'"],
    ['the same name twice', '  - { metaclass: Class, name: A }\n  - { metaclass: Class, name: A }', 'shop::A is defined more than once'],
    ['the same id twice', '  - { metaclass: Class, name: A, id: i }\n  - { metaclass: Class, name: B, id: i }', 'has the same id as shop::A'],
    ['realizing a class', '  - { metaclass: Class, name: A }\n  - { metaclass: Class, name: B, interfaceRealizations: [A] }', "realizes 'A'"],
    ['two wholes', '  - { metaclass: Class, name: A }\n  - { metaclass: Association, id: x, memberEnds: [{ type: A, aggregation: composite }, { type: A, aggregation: shared }] }', 'has two wholes'],
  ])('reports %s', (_, shop, message) => {
    expect(messages(project(shop)).join('\n')).toContain(message);
  });

  it.each([
    ["a state machine among the nested classes", "nestedClassifiers: [{ metaclass: StateMachine, name: B, subvertices: [{ metaclass: State, name: s }] }]", "shop::A::B is a StateMachine, which doesn't belong in `nestedClassifiers`. Move it to `ownedBehaviors`"],
    ["a component inside a class", "nestedClassifiers: [{ metaclass: Component, name: B }]", "shop::A::B is a Component, which doesn't belong in `nestedClassifiers`. Move it to `packagedElements` of a package"],
    ["an operation among the attributes", "ownedAttributes: [{ metaclass: Operation, name: b, type: Nope }]", "shop::A::b is an Operation"],
    ["a class among the state machines", "ownedBehaviors: [{ metaclass: Class, name: B, subvertices: [] }]", "Move it to `nestedClassifiers`"],
    ["a transition among the states", "ownedBehaviors: [{ name: B, subvertices: [{ metaclass: Transition, name: t }] }]", "shop::A::B::t is a Transition, which doesn't belong in `subvertices`. Move it to `transitions`"],
    ["a state among the actions", "ownedOperations: [{ name: b, method: [{ metaclass: ConditionalNode, test: x, then: [{ metaclass: State }] }] }]", "which doesn't belong in `then`. Move it to `subvertices`"],
    ["something the format doesn't know", "nestedClassifiers: [{ metaclass: Klass, name: B }]", "shop::A::B is a Klass, which doesn't belong in `nestedClassifiers`. This format has no such element"],
  ])("reports %s, once", (_, part, message) => {
    const found = messages(project(`  - { metaclass: Class, name: A, ${part} }`));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(message);
  });

  it("reports an element in the model's own list, or a profile, that belongs elsewhere", () => {
    const files = project("  - { metaclass: Class, name: A }", "profile: retail\nownedTypes: [{ metaclass: Actor, name: Buyer }]\nstereotypes: []\n");
    files.set("types.uml.yaml", "model: demo\npackagedElements:\n  - { metaclass: Actor, name: Customer }\n  - { metaclass: Association, memberEnds: [{ type: A }, { type: A }] }\n");
    expect(messages(files)).toEqual([
      "Customer is an Actor, which doesn't belong in `packagedElements` of the model. Move it to `packagedElements` of a package",
      "Association is an Association, which doesn't belong in `packagedElements` of the model. Move it to `packagedElements` of a package",
      "retail::Buyer is an Actor, which doesn't belong in `ownedTypes`. Move it to `packagedElements` of a package",
    ]);
  });

  it("accepts items that say what they are", () => {
    expect(messages(project("  - { metaclass: Class, name: A, ownedAttributes: [{ metaclass: Property, name: x, type: String }], nestedClassifiers: [{ metaclass: Signal, name: sent }], ownedBehaviors: [{ metaclass: StateMachine, name: M, subvertices: [{ metaclass: Pseudostate, kind: initial, name: i }, { metaclass: State, name: s }], transitions: [{ metaclass: Transition, source: i, target: s }] }] }"))).toEqual([]);
  });

  it.each([
    ['an unknown metaclass', '  - { metaclass: Klass, name: A }', /all\.uml\.yaml: element 1: `metaclass`/],
    ['an association with one end', '  - { metaclass: Association, memberEnds: [{ type: A }] }', /two `memberEnds`/],
    ['broken YAML', '  - { metaclass: Class', /not valid YAML/],
  ])('refuses %s, naming the file', (_, shop, message) => {
    expect(() => readUml(project(shop))).toThrow(message);
  });

  it('says what the earlier format can\'t hold', () => {
    const { notes } = umlToDictionary(project(`
  - metaclass: Class
    name: A
    id: a
    appliedStereotypes: { "governance::Unit": { kind: x } }
  - { metaclass: Association, id: x, name: knows, memberEnds: [{ type: A }, { type: A }] }
`));
    expect(notes.join('\n')).toMatch(/governance::Unit.kind has no place[\s\S]*lose their name/);
  });
});

describe('writing a converted project', () => {
  const conversion = { files: new Map([['a.yaml', 'x: 1\n']]), otherFiles: ['notes.md'], notes: [], losses: [], problems: [] } as never;
  let source: string;
  beforeEach(() => {
    source = fs.mkdtempSync(path.join(os.tmpdir(), 'uml-'));
    fs.writeFileSync(path.join(source, 'notes.md'), 'hello');
  });

  it('copies the other files along', () => {
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'uml-'));
    writeProject(source, target, conversion, ['notes.md'], new Map([['notes.md', 'hello']]));
    expect(fs.readdirSync(target).sort()).toEqual(['a.yaml', 'notes.md']);
  });

  it('never writes into the project, or over other files', () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'uml-'));
    fs.writeFileSync(path.join(other, 'mine.txt'), '');
    expect(() => writeProject(source, source, conversion, [], new Map())).toThrow('outside the project');
    expect(() => writeProject(source, path.join(source, 'uml'), conversion, [], new Map())).toThrow('outside the project');
    expect(() => writeProject(source, other, conversion, [], new Map())).toThrow('already has files');
  });
});
