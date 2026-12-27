import { expect, it } from 'vitest';
import type { ChangeNode } from '../../../types/changes';
import { changeGraph } from '../changeGraph';

const node = (metaclass: string, name: string, status: ChangeNode['status'], more: Partial<ChangeNode> = {}): ChangeNode =>
  ({ key: name, id: name, metaclass, name, status, properties: [], children: [], ...more });

it('draws the classes and relations that changed, and names the rest', () => {
  const { boxes, lines, others } = changeGraph([
    node('Package', 'sales', 'unchanged', { children: [
      node('Class', 'Order', 'changed', {
        properties: [{ name: 'generalizations', before: 'Document', after: 'Document, Base' }, { name: 'description', after: 'x' }],
        children: [
          node('Property', 'total', 'added', { properties: [{ name: 'type', after: 'Real' }] }),
          node('Property', 'notes', 'changed', { properties: [{ name: 'multiplicity', before: '0..1', after: '1' }] }),
          node('Operation', 'close', 'unchanged'),
        ],
      }),
      node('Class', 'Base', 'added'),
      node('Association', 'Order – User', 'unchanged', {
        ends: [{ id: 'Order', name: 'Order', package: 'sales' }, { id: 'User', name: 'User', package: 'users' }],
        children: [node('Property', 'customer', 'changed', { oldName: 'user', properties: [{ name: 'name', before: 'user', after: 'customer' }] })],
      }),
      node('View', 'checkout', 'added'),
    ] }),
  ]);
  expect(boxes.find((b) => b.key === 'Order')!.rows).toEqual(['~ description', '+ total: Real', '~ notes (0..1 → 1)', '~ operation close']);
  expect(boxes.find((b) => b.name === 'User')).toMatchObject({ isContext: true, package: 'users', status: 'unchanged' });
  expect(lines).toMatchObject([
    { from: 'Order', to: 'Base', kind: 'generalization', status: 'added' },
    { from: 'Order', to: 'context User', kind: 'association', status: 'changed', label: '~ user → customer' },
  ]);
  expect(others.map((o) => o.children.map((c) => c.name))).toEqual([['checkout']]);
});
