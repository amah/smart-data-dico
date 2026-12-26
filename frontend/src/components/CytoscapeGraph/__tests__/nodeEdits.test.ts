import { expect, it } from 'vitest';
import { withEdits } from '../nodeEdits';

const node = (name: string) => ({ group: 'nodes' as const, data: { id: name, name, label: name, service: 'sales', type: 'entity' } });
const edge = { group: 'edges' as const, data: { id: 'e', source: 'Order', target: 'User' } };

it('keeps what was styled, hidden or moved when the diagram is built again', () => {
  const result = withEdits([node('Order'), node('User'), node('Item'), edge], new Map([
    ['sales/Order', { styleName: 'warm', hidden: true }],
    ['sales/User', { isGone: true }],
  ]), [{ name: 'warm' }]);
  expect(result.map((e) => e.data.id)).toEqual(['Order', 'Item']);
  expect(result[0]).toMatchObject({ data: { styleName: 'warm', hidden: true }, style: { opacity: 0.35 } });
  expect(result[1]).toEqual(node('Item'));
});
