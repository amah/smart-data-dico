import { describe, expect, it } from 'vitest';
import type { Entity } from '../../types';
import { applyDefinition, definitionOf, entityResolver, possibleParents, withChanges } from '../entityDefinition';
import { stereotypeFitsKind } from '../uml';

const entity = (name: string, extra: Partial<Entity> = {}): Entity => ({ uuid: `u-${name}`, name, attributes: [], ...extra });
const party = entity('Party', { isAbstract: true });
const person = entity('Person', { extends: ['Party'] });
const employee = entity('Employee', { extends: ['u-Person'] });
const payable = entity('Payable', { kind: 'interface' });
const all = [party, person, employee, payable];
const resolve = entityResolver(all);
const written = (e: Entity) => JSON.parse(JSON.stringify(e)); // as sent to the server

describe('entity definition', () => {
  it('writes an untouched entity back as it was', () => {
    const orm = entity('Old', { isAbstract: false, kind: 'class', metadata: [{ name: 'orm.extends', value: 'Party' }] });
    for (const e of [...all, orm]) {
      expect(written(applyDefinition(e, definitionOf(e), resolve))).toEqual({ ...e, metadata: e.metadata ?? [] });
    }
  });

  it('offers parents of the same kind that would not make a circle', () => {
    expect(possibleParents(party, 'class', all).map((e) => e.name)).toEqual([]);
    expect(possibleParents(employee, 'class', all).map((e) => e.name)).toEqual(['Party', 'Person']);
    expect(possibleParents(person, 'interface', all).map((e) => e.name)).toEqual(['Payable']);
  });

  it('drops what a new kind cannot have, but keeps references it cannot find', () => {
    const from = entity('Money', { isAbstract: true, extends: ['Party', 'elsewhere'], implements: ['Payable'] });
    const saved = written(applyDefinition(from, { ...definitionOf(from), kind: 'enumeration', literals: [{ name: ' EUR ', description: '' }, { name: '' }] }, resolve));
    expect(saved).toMatchObject({ kind: 'enumeration', extends: ['elsewhere'], literals: [{ name: 'EUR' }] });
    expect(saved).not.toHaveProperty('implements');
    expect(saved).not.toHaveProperty('isAbstract');
    expect(written(applyDefinition(saved, { ...definitionOf(saved), kind: 'class' }, resolve))).not.toHaveProperty('literals');
  });

  it('keeps orm.extends in step with a changed supertype', () => {
    const old = entity('Old', { metadata: [{ name: 'orm.extends', value: 'Party' }, { name: 'owner', value: 'sales' }] });
    const changed = applyDefinition(old, { ...definitionOf(old), extends: ['u-Person'] }, resolve);
    expect(changed).toMatchObject({ extends: ['u-Person'], metadata: [{ name: 'orm.extends', value: 'u-Person' }, { name: 'owner' }] });
    const cleared = applyDefinition(old, { ...definitionOf(old), extends: [] }, resolve);
    expect(written(cleared)).toMatchObject({ metadata: [{ name: 'owner', value: 'sales' }] });
    expect(definitionOf(cleared).extends).toEqual([]);
  });

  it('matches stereotypes to kinds', () => {
    expect(stereotypeFitsKind({ metaclass: 'Classifier' }, 'enumeration')).toBe(true);
    expect(stereotypeFitsKind({ metaclass: 'DataType' }, 'enumeration')).toBe(true);
    expect(stereotypeFitsKind({ metaclass: 'Class' }, 'interface')).toBe(false);
    expect(stereotypeFitsKind({}, 'interface')).toBe(true);
  });
});

it('keeps the label and value of a literal', () => {
  const level = { uuid: 'l', name: 'Level', attributes: [], kind: 'enumeration', literals: [{ name: 'LOW', label: 'Low', value: 1 }] } as unknown as Entity;
  const definition = definitionOf(level);
  const saved = applyDefinition(level, { ...definition, literals: [{ ...definition.literals[0], name: 'LOWEST ' }] }, () => undefined);
  expect(saved.literals).toEqual([{ name: 'LOWEST', label: 'Low', value: 1 }]);
});

it('saves only what was changed, on top of what others saved since', () => {
  const loaded = { uuid: 'o', name: 'Order', attributes: [], isAbstract: true, metadata: [{ name: 'a', value: '1' }] } as unknown as Entity;
  const latest = { ...loaded, reviewComments: [{ uuid: 'c' }], rules: [{ uuid: 'r' }] } as unknown as Entity;
  const saved = withChanges(latest, loaded, { ...loaded, isAbstract: undefined, extends: ['p'] });
  expect(saved).toEqual({ ...latest, isAbstract: undefined, extends: ['p'] });
});
