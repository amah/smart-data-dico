import { compareModels, countChanges, type ChangeNode } from '../compare.js';
import { UmlProject } from '../project.js';
import { ModelReader } from '../reader.js';

const model = (packages: Record<string, string>) => new ModelReader(UmlProject.open(new Map([
  ['dico.config.json', '{"format":"uml"}'], ['model.uml.yaml', 'model: m\n'],
  ...Object.entries(packages).map(([name, body]): [string, string] => [`${name}/package.uml.yaml`, `package: ${name}\npackagedElements:\n${body}`]),
])).umlModel);

const USER = '  - { metaclass: Class, id: user, name: User }\n';
const ORDER = `
  - metaclass: Class
    id: order
    name: Order
    ownedAttributes:
      - { id: notes, name: notes, type: String, multiplicity: 0..1 }
      - { id: total, name: total, type: Real, appliedStereotypes: { validation::Text: { maxLength: 10 } } }
    ownedOperations: [{ id: pay, name: pay, method: [{ metaclass: OpaqueAction, body: check }] }]
    ownedBehaviors:
      - metaclass: StateMachine
        id: life
        name: life
        subvertices: [{ metaclass: State, name: open }, { metaclass: State, name: closed }]
        transitions: [{ id: t, source: open, target: closed, trigger: close, guard: paid }]
  - metaclass: Association
    id: rel
    memberEnds: [{ type: User, name: customer }, { type: Order, name: orders, multiplicity: '*' }]
`;

/** Path of names to each element that changed, with its status and properties. */
function flat(nodes: ChangeNode[], path = ''): Record<string, string[]> {
  return Object.assign({}, ...nodes.map((n) => {
    const at = path ? `${path} / ${n.name}` : n.name;
    return {
      ...(n.status !== 'unchanged' && { [at]: [n.status, ...n.properties.map((p) => `${p.name}: ${p.before} → ${p.after}`)] }),
      ...(n.status === 'added' || n.status === 'removed' ? {} : flat(n.children, at)),
    };
  }));
}
const changes = (before: Record<string, string>, after: Record<string, string>) => compareModels(model(before), model(after));

it('finds nothing between a model and itself', () => {
  expect(changes({ sales: USER + ORDER }, { sales: USER + ORDER })).toEqual([]);
});

it('gives each change under the element it is on, for every kind of element', () => {
  const edited = ORDER.replace('0..1', '1').replace('maxLength: 10', 'maxLength: 20').replace('body: check', 'body: check twice')
    .replace('guard: paid', 'guard: paid in full').replace('name: customer', 'name: buyer').replace('name: closed }]', 'name: closed }, { metaclass: State, name: held }]');
  const result = changes({ sales: USER + ORDER }, { sales: USER + edited });
  expect(flat(result)).toEqual({
    'sales / Order / notes': ['changed', 'multiplicity: 0..1 → 1'],
    'sales / Order / total': ['changed', 'maxLength: 10 → 20'],
    'sales / Order / pay': ['changed', 'method: check → check twice'],
    'sales / Order / life / held': ['added'],
    'sales / Order / life / open → closed on close': ['changed', 'guard: paid → paid in full'],
    'sales / Order – User / buyer': ['changed', 'name: customer → buyer'],
  });
  expect(countChanges(result)).toBe(6);
  const notes = result[0].children[0].children[0];
  expect(notes.properties[0].breaking).toBe('A value is now required');
  // Only the branches with a change are sent.
  expect(result[0].children.map((c) => c.name)).toEqual(['Order', 'Order – User']);
});

it('counts a class with everything in it once', () => {
  const result = changes({ sales: USER + ORDER }, { sales: USER });
  expect(flat(result)).toEqual({ 'sales / Order': ['removed'], 'sales / Order – User': ['removed'] });
  expect(countChanges(result)).toBe(2);
});

it('tells an element that went to another package once, there', () => {
  const result = changes({ sales: ORDER.replace(/type: User/, 'type: users::User') + USER.replace('user,', 'other,').replace('User', 'Other'), users: USER },
    { sales: ORDER.replace(/type: User/, 'type: sales::User') + USER + USER.replace('user,', 'other,').replace('User', 'Other'), users: '  []\n' });
  expect(flat(result)).toEqual({ 'sales / User': ['moved', 'package: users → sales'] });
});

it('follows a rename: what refers to the element is the same', () => {
  const result = changes({ sales: USER + ORDER }, { sales: USER.replace('name: User', 'name: Client') + ORDER.replace('type: User', 'type: Client') });
  expect(flat(result)).toEqual({ 'sales / Client': ['changed', 'name: User → Client'] });
  expect(result[0].children[0].oldName).toBe('User');
});

it('says when a type is no longer there', () => {
  const own = ORDER.replace('type: String', 'type: Kind');
  const kind = '  - { metaclass: DataType, id: kind, name: Kind }\n';
  const [sales] = changes({ sales: USER + own + kind }, { sales: USER + own });
  expect(sales.children[0].children[0].properties[0]).toEqual({ name: 'type', before: 'Kind', after: "Kind (doesn't exist)", breaking: 'Its type no longer exists' });
});

it('leaves out the times the app writes at each save', () => {
  const stamped = (time: string) => USER.replace('name: User', `name: User, appliedStereotypes: { governance::Lifecycle: { updatedAt: '${time}' } }`);
  expect(changes({ sales: stamped('2026-01-01') }, { sales: stamped('2026-01-02') })).toEqual([]);
  expect(changes({ sales: USER }, { sales: stamped('2026-01-02') })).toEqual([]);
});

it('matches elements with the same name and no id by what is in them', () => {
  const rules = (...bodies: string[]) => `  - { metaclass: Class, id: a, name: A, ownedRules: [${bodies.map((b) => `{ name: rule, specification: { body: ${b} } }`).join(', ')}] }\n`;
  const [project] = [changes({ sales: rules('one', 'two') }, { sales: rules('two') })];
  const removed = JSON.stringify(project);
  expect(removed).toContain('"status":"removed"');
  expect(removed).toContain('one');
  expect(removed).not.toContain('"status":"changed"');
});

it('sees no change in what refers to a class that got an id', () => {
  const order = '  - { metaclass: Class, id: order, name: Order, ownedAttributes: [{ id: by, name: by, type: User }] }\n';
  const result = changes({ sales: '  - { metaclass: Class, name: User }\n' + order }, { sales: USER + order });
  expect(JSON.stringify(result)).not.toContain('"by"');
});
