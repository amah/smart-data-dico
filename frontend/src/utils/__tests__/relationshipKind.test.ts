import { expect, it } from 'vitest';
import { Cardinality, type Relationship, type RelationshipEnd } from '../../types';
import { relationshipKindOf } from '../uml';

const between = (source: Partial<RelationshipEnd>, target: Partial<RelationshipEnd>, more: Partial<Relationship> = {}): Relationship => ({
  uuid: 'r',
  source: { entity: 'order', cardinality: Cardinality.ONE, ...source },
  target: { entity: 'item', cardinality: Cardinality.MANY, ...target },
  ...more,
});

it.each([
  ['a plain association', between({}, {}), 'association'],
  ['parts that are shared', between({ aggregation: 'shared' }, {}), 'association'],
  ['parts of the first end', between({ aggregation: 'composite' }, {}), 'embedded'],
  ['parts of the second end', between({}, { aggregation: 'composite' }), 'embedded'],
  ['parts in the earlier format', between({ stereotype: 'composition' }, {}), 'embedded'],
  ['parts that only the named ends tell', between({}, {}, { ends: [{ entity: 'order', cardinality: Cardinality.ONE, aggregation: 'composite' }, { entity: 'item', cardinality: Cardinality.MANY }] }), 'embedded'],
  ['parts held by attributes', between({ aggregation: 'composite' }, { referenceAttributes: ['orderId'] }), 'embedded'],
  ['an end held by attributes', between({}, { referenceAttributes: ['orderId'] }), 'reference'],
  ['no attributes in the list', between({ referenceAttributes: [] }, {}), 'association'],
])('names %s', (_, relationship, kind) => {
  expect(relationshipKindOf(relationship)).toBe(kind);
});
