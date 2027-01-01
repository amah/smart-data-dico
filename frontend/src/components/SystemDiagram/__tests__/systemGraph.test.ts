import { expect, it } from 'vitest';
import type { SystemElement, SystemMetaclass, SystemModel } from '../../../types/system';
import { linkedTo, usersOf } from '../../../utils/system';
import { systemGraph } from '../systemGraph';

const el = (metaclass: SystemMetaclass, id: string, more: Partial<SystemElement> = {}): SystemElement => ({ metaclass, id, name: id, package: 'sales', ...more });
const ref = (id: string) => ({ id, name: id });
const model: SystemModel = {
  canHold: true, classes: [], interfaces: [{ id: 'Payments', name: 'Payments', package: 'sales' }],
  elements: [
    el('Component', 'Shop', { required: [ref('Payments')] }),
    el('Component', 'Bank', { package: 'finance', provided: [ref('Payments')] }),
    el('Component', 'Reports', { package: 'finance' }),
    el('UseCase', 'Order', { subjects: [ref('Shop')], includes: [ref('SignIn')], extensionPoints: ['pay'] }),
    el('UseCase', 'SignIn', { package: 'users' }),
    el('UseCase', 'Voucher', { extends: [{ extendedCase: ref('Order'), extensionPoint: 'pay', condition: 'has one' }] }),
    el('Actor', 'Customer'),
    el('Artifact', 'shop.war', { manifestations: [ref('Shop')] }),
    el('Artifact', 'spare.jar'),
    el('Node', 'A', { deployments: [ref('shop.war')] }),
    el('Device', 'B', { deployments: [ref('shop.war'), ref('gone')] }),
  ],
  links: [
    { id: 'l1', metaclass: 'Association', package: 'sales', memberEnds: [{ type: ref('Customer') }, { type: ref('Order') }] },
    { id: 'l2', metaclass: 'CommunicationPath', package: 'sales', memberEnds: [{ type: ref('A') }, { type: ref('B') }] },
  ],
};
const names = (lines: Array<{ from: string; to: string; kind: string; label?: string }>) => lines.map((l) => [l.from, l.kind, l.to, l.label ?? ''].join(' ').trim()).sort();

it('puts use cases in their system, with those of other packages they lead to', () => {
  const { boxes, lines } = systemGraph(model, 'use-case', 'sales');
  expect(boxes.find((b) => b.id === 'Order')!.parent).toBe('in Shop');
  expect(boxes.find((b) => b.id === 'in Shop')).toMatchObject({ element: 'Shop', isFrame: true });
  expect(boxes.find((b) => b.id === 'SignIn')).toMatchObject({ isContext: true });
  expect(names(lines)).toEqual(['Customer link Order', 'Order dependency SignIn «include»', 'Voucher dependency Order «extend»\npay\n[has one]']);
});

it('joins components by the interfaces that one provides and the other needs', () => {
  const { boxes, lines } = systemGraph(model, 'component', 'sales');
  expect(boxes.map((b) => b.id).sort()).toEqual(['Bank', 'Payments', 'Shop']);
  expect(names(lines)).toEqual(['Bank provides Payments', 'Shop dependency Payments «use»']);
});

it('puts an artifact on each node it is installed on', () => {
  const { boxes, lines } = systemGraph(model, 'deployment');
  expect(boxes.filter((b) => b.element === 'shop.war').map((b) => b.parent)).toEqual(['A', 'B']);
  expect(boxes.some((b) => b.id === 'spare.jar')).toBe(true);
  expect(names(lines)).toEqual(['A link B', 'shop.war on A dependency Shop «manifest»', 'shop.war on B dependency Shop «manifest»']);
});

it('knows what refers to an element', () => {
  expect(linkedTo(model, 'Order')).toEqual(['Customer']);
  expect(usersOf(model, 'Shop').map((u) => [u.label, u.elements.map((e) => e.id)])).toEqual([['Use cases', ['Order']], ['Packaged in', ['shop.war']]]);
});

it('shows an artifact on the node of another package, with nothing else of that node', () => {
  const shared: SystemModel = { ...model, links: [], elements: [
    el('Artifact', 'orders.jar'),
    el('Artifact', 'users.jar', { package: 'users' }),
    el('Node', 'Server', { package: 'users', deployments: [ref('orders.jar'), ref('users.jar')] }),
    el('Node', 'Empty', { package: 'users' }),
  ] };
  const { boxes } = systemGraph(shared, 'deployment', 'sales');
  expect(boxes.map((b) => [b.element, b.parent])).toEqual([['Server', undefined], ['orders.jar', 'Server']]);
  expect(boxes[0]).toMatchObject({ isContext: true, isFrame: true });
});

it('names the other systems of a use case', () => {
  const several: SystemModel = { ...model, links: [], elements: [
    el('Component', 'Shop'), el('Component', 'Backoffice'),
    el('UseCase', 'Refund', { subjects: [ref('gone'), ref('Shop'), ref('Backoffice')] }), el('UseCase', 'Order', { subjects: [ref('Shop')] }),
  ] };
  const { boxes } = systemGraph(several, 'use-case', 'sales');
  expect(boxes.find((b) => b.id === 'Refund')).toMatchObject({ parent: 'in Shop', alsoIn: ['gone', 'Backoffice'] });
  expect(boxes.find((b) => b.id === 'Order')).not.toHaveProperty('alsoIn');
});
