/** Attributes that hold a part give a composition edge from their owner (#embed). */
import { expect, it } from 'vitest';
import { buildEmbeddedEdges } from '../embeddedEdges';
import { attr, cls, part } from './fixtures';

const ORDER = cls('Order', { ownedAttributes: [attr('id'), part('shippingAddress', 'Address'), part('billingAddress', 'Address')] });
const ADDRESS = cls('Address');

it('draws one composition per attribute, with the diamond at the owner', () => {
  const edges = buildEmbeddedEdges([ORDER, ADDRESS], 'logical');
  expect(edges.map((e) => e.data.label)).toEqual(['shippingAddress', 'billingAddress']);
  for (const e of edges) {
    expect(e.data).toMatchObject({ source: 'Order', target: 'Address', edgeType: 'composition', sourceArrow: 'diamond', targetArrow: 'none' });
  }
});

it('leaves out parts that are not on the canvas, and attributes that own nothing', () => {
  expect(buildEmbeddedEdges([ORDER], 'logical')).toHaveLength(0);
  const plain = cls('P', { ownedAttributes: [{ ...part('shape', 'Address'), aggregation: undefined }] });
  expect(buildEmbeddedEdges([plain, ADDRESS], 'structural')).toHaveLength(0);
});
