import { Cardinality, normalizeRelationship, validateEntity, type Entity, type Relationship } from '../EntitySchema.js';
import { aggregationOf, entityStructureErrors, generalizationsOf, multiplicityOf, parseMultiplicity, relationshipStructureErrors } from '../umlStructure.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const rel = (a: object, b: object = {}): Relationship => ({
  uuid: 'r', ends: [{ entity: A, cardinality: 'one', ...a }, { entity: B, cardinality: 'many', ...b }],
}) as unknown as Relationship;
const entity = (extra: object): Entity => ({ uuid: A, name: 'E', attributes: [], ...extra }) as Entity;

it.each([
  ['1', 1, 1], [1, 1, 1], ['*', 0, Infinity], ['0..1', 0, 1], ['1..*', 1, Infinity], ['2..5', 2, 5], [' 0..* ', 0, Infinity],
])('reads multiplicity %s', (text, lower, upper) => {
  expect(parseMultiplicity(text)).toEqual({ lower, upper });
});

it.each(['', '0', '5..2', '1..', 'n', '-1', '1..*..2', undefined])('rejects multiplicity %s', (text) => {
  expect(parseMultiplicity(text)).toBeNull();
});

describe('normalizeRelationship', () => {
  it('derives one/many from the multiplicity, in both shapes', () => {
    const n = normalizeRelationship(rel({ cardinality: undefined, multiplicity: '0..1' }, { cardinality: 'one', multiplicity: '1..*' }))!;
    expect(n.ends!.map((e) => e.cardinality)).toEqual([Cardinality.ONE, Cardinality.MANY]);
    expect(n.source).toMatchObject({ cardinality: 'one', multiplicity: '0..1' });
    expect(n.target).toMatchObject({ cardinality: 'many', multiplicity: '1..*' });
  });

  it('lets ends[] decide when source/target lag behind', () => {
    const both = { ...rel({ multiplicity: '1', aggregation: 'composite' }, { multiplicity: '2..5' }), source: { entity: A, cardinality: 'one' }, target: { entity: B, cardinality: 'one' } } as Relationship;
    const n = normalizeRelationship(both)!;
    expect(n.source.aggregation).toBe('composite');
    expect(n.target).toMatchObject({ cardinality: 'many', multiplicity: '2..5' });
  });

  it('adds nothing to a relationship that uses none of it', () => {
    const plain = { ...rel({}), source: { entity: A, cardinality: 'one' }, target: { entity: B, cardinality: 'many' } } as Relationship;
    expect(normalizeRelationship(plain)).toEqual(plain);
    expect(Object.keys(normalizeRelationship(plain)!.source)).toEqual(['entity', 'cardinality']);
  });
});

it('reads the older spellings as the same facts', () => {
  expect(aggregationOf({ stereotype: 'composition' })).toBe('composite');
  expect(multiplicityOf({ cardinality: Cardinality.MANY })).toBe('*');
  expect(generalizationsOf({ metadata: [{ name: 'orm.extends', value: 'Party' }] })).toEqual(['Party']);
  expect(generalizationsOf({ extends: [B], metadata: [{ name: 'orm.extends', value: 'Party' }] })).toEqual([B]);
});

it('explains what is wrong with a relationship', () => {
  expect(relationshipStructureErrors(rel({ multiplicity: 'lots' }))[0]).toContain("'lots' is not valid");
  expect(relationshipStructureErrors(rel({ aggregation: 'strong' }))[0]).toContain('not one of');
  expect(relationshipStructureErrors(rel({ aggregation: 'composite' }, { aggregation: 'shared' }))[0]).toContain('Only one end');
  expect(relationshipStructureErrors(rel({ aggregation: 'composite', multiplicity: '0..*' }))[0]).toContain('at most one whole');
  expect(relationshipStructureErrors(rel({ aggregation: 'shared', multiplicity: '0..*' }))).toEqual([]);
});

it('explains what is wrong with an entity, on every save', () => {
  expect(entityStructureErrors(entity({ kind: 'enumeration', literals: [{ name: 'EUR' }, { name: 'USD' }] }))).toEqual([]);
  expect(validateEntity(entity({ kind: 'trait' })).errors[0]).toContain("Kind 'trait'");
  expect(entityStructureErrors(entity({ literals: [{ name: 'X' }] }))[0]).toContain('Only an enumeration');
  expect(entityStructureErrors(entity({ kind: 'enumeration', literals: [{ name: 'X' }, { name: 'X' }] }))[0]).toContain('same name');
  expect(entityStructureErrors(entity({ extends: 'Party' }))[0]).toContain('must be a list');
});
