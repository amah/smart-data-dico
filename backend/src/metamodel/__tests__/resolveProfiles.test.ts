import { DDD_PROFILE } from '../dddProfile.js';
import { resolveProfiles } from '../resolveProfiles.js';
import type { Profile } from '../types.js';
import { UML_METACLASSES, getMetaclass, isKindOf } from '../umlCore.js';

const messages = (...profiles: unknown[]) => resolveProfiles(profiles as Profile[]).problems.map((p) => `${p.severity} ${p.profile}: ${p.message}`);
const find = (name: string, ...profiles: Profile[]) => resolveProfiles(profiles).stereotypes.find((s) => s.name === name);

describe('UML core', () => {
  it('only refers to metaclasses it defines', () => {
    const primitives = new Set(['String', 'Boolean', 'Integer', 'UnlimitedNatural', 'AggregationKind']);
    for (const m of UML_METACLASSES) {
      if (m.specializes) expect(getMetaclass(m.specializes)).toBeDefined();
      for (const p of m.properties ?? []) expect(primitives.has(p.type) || !!getMetaclass(p.type)).toBe(true);
    }
    expect(isKindOf('Component', 'Classifier')).toBe(true);
    expect(isKindOf('Class', 'Component')).toBe(false);
  });
});

describe('resolveProfiles', () => {
  it('accepts the built-in DDD profile', () => {
    expect(messages(DDD_PROFILE)).toEqual([]);
  });

  it('fills in what a stereotype inherits, across profiles', () => {
    const shop: Profile = {
      name: 'shop', extends: 'ddd',
      stereotypes: [{ name: 'priced-aggregate', specializes: 'aggregate-root', properties: [{ name: 'currency', type: 'string' }, { name: 'invariants', type: 'string' }], notation: { badge: '€' } }],
    };
    // Order given doesn't matter.
    const s = find('priced-aggregate', shop, DDD_PROFILE)!;
    expect(s.appliesTo).toBe('Class');
    expect(s.properties.map((p) => `${p.name}:${p.type}`)).toEqual(['bounded-context:string', 'invariants:string', 'currency:string']);
    expect(s.notation).toEqual({ badge: '€', border: 'primary', borderWidth: 4, emphasis: 2 });
  });

  it('inherits whether diagrams show it, unless it says otherwise', () => {
    const profile: Profile = { name: 'x', stereotypes: [
      { name: 'secured', appliesTo: 'Class', showInDiagrams: false }, { name: 'top-secret', specializes: 'secured' }, { name: 'vault', specializes: 'secured', showInDiagrams: true },
    ] };
    expect(resolveProfiles([profile]).stereotypes.map((s) => s.showInDiagrams)).toEqual([false, false, true]);
    expect(messages({ name: 'x', stereotypes: [{ name: 'a', appliesTo: 'Class', showInDiagrams: 'no' }] })[0]).toContain('`showInDiagrams` must be true or false');
  });

  it('rejects what is not an extension of UML', () => {
    expect(messages({ name: 'x', stereotypes: [{ name: 'a', appliesTo: 'Gizmo' }] })).toEqual(["error x: Stereotype 'a' applies to 'Gizmo', which is not a UML metaclass known here"]);
    expect(messages({ name: 'x', stereotypes: [{ name: 'a' }] })[0]).toContain('needs `appliesTo`');
    expect(messages({ name: 'uml' })[0]).toContain('built-in core');
    expect(messages({ name: 'x', stereotypes: [{ name: 'a', appliesTo: 'Class' }, { name: 'b', specializes: 'a', appliesTo: 'Property' }] })[0]).toContain("parent 'a' applies to 'Class'");
  });

  it('reports typos and wrong shapes', () => {
    expect(messages(null)[0]).toContain('must be an object');
    expect(messages({ name: 'x', stereotype: [] })[0]).toContain('unknown key `stereotype`');
    expect(messages({ name: 'x', stereotypes: [{ name: 'a', appliesTo: 'Class', properties: [{ name: 'p', type: 'strng' }] }] })[0]).toContain("unknown type 'strng'");
    expect(messages({ name: 'x', stereotypes: [{ name: 'a', appliesTo: 'Class', notation: { opacity: 4 } }] })[0]).toContain('opacity must be 0..1');
    expect(messages({ name: 'x', extends: 7 })[0]).toContain('`extends` must be');
  });

  it('takes shapes made of path data only', () => {
    const shape = (s: object) => messages({ name: 'x', shapes: [s] });
    expect(shape({ name: 'price-tag', path: 'M0 0H70L100 50L70 100H0Z', viewBox: '0 0 100 100' })).toEqual([]);
    expect(shape({ name: 'bad', path: '<svg onload="x()"/>' })[0]).toContain('must be the path data of an SVG');
    expect(shape({ name: 'bad', path: 'M0 0', viewBox: '0 0 0 9' })[0]).toContain('must be four numbers');
    expect(shape({ name: 'bad', path: 'M0 0', image: 'x' })[0]).toContain('unknown key `image`');
    expect(messages({ name: 'x', shapes: 'none' })[0]).toContain('`shapes` must be a list');
  });

  it('survives cycles, and keeps the healthy profiles', () => {
    const result = resolveProfiles([{ name: 'a', extends: 'b' }, { name: 'b', extends: 'a' }, { name: 'c', stereotypes: [{ name: 'p', specializes: 'q' }, { name: 'q', specializes: 'p' }] }, DDD_PROFILE]);
    expect(result.profiles.map((p) => p.name)).toEqual(['ddd']);
    expect(new Set(result.problems.map((p) => p.profile))).toEqual(new Set(['a', 'b', 'c']));
  });

  it('leaves out a profile whose parent has errors, or that hides its dependency', () => {
    expect(messages({ name: 'bad', stereotypes: [{ name: 'a', appliesTo: 'Gizmo' }] }, { name: 'child', extends: 'bad' })[1]).toContain("Extends 'bad', which has errors");
    expect(messages(DDD_PROFILE, { name: 'x', stereotypes: [{ name: 'a', specializes: 'repository' }] })[0]).toContain("add 'ddd' to `extends`");
    expect(messages(DDD_PROFILE, { name: 'x', extends: 'ddd', stereotypes: [{ name: 'repository', appliesTo: 'Class' }] })[0]).toContain("already exists in profile 'ddd'");
  });

  it('warns when the dictionary has nothing to put the stereotype on', () => {
    const result = resolveProfiles([{ name: 'x', stereotypes: [{ name: 'microservice', appliesTo: 'Component' }] }]);
    expect(result.problems).toEqual([expect.objectContaining({ severity: 'warning' })]);
    expect(result.profiles).toHaveLength(1);
  });
});
