import fs from 'fs';
import path from 'path';
import { dictionaryToUml, umlToDictionary } from '../convert.js';
import type { ProjectFiles, Raw } from '../dictionaryFormat.js';
import { asFiles, dense } from './denseProject.js';
import { differences, readDictionary, sorted } from '../dictionaryFormat.js';
import type { UmlAssociation, UmlClassifier } from '../types.js';

const find = (model: ReturnType<typeof dictionaryToUml>['model'], pkg: string, name: string) =>
  model.packages.find((p) => p.path === pkg)!.packagedElements.find((e) => e.name === name && e.metaclass !== 'Package') as UmlClassifier;

describe('dictionary to UML', () => {
  const converted = dictionaryToUml(asFiles(dense()), 'dense');
  const order = find(converted.model, 'shop', 'Order');
  const attribute = (name: string) => order.ownedAttributes!.find((a) => a.name === name)!;

  it('loses nothing on a project that uses everything', () => {
    expect(converted.losses).toEqual([]);
  });

  it('puts every value under the stereotype that defines it', () => {
    expect(order.appliedStereotypes).toMatchObject({
      'retail::PricedAggregate': { currency: 'EUR', 'bounded-context': 'sales' }, // the second one is inherited from ddd
      'persistence::Table': { name: 'orders' },
      'governance::Lifecycle': { status: 'approved' },
      'custom::ClassifierData': { legacy: { a: [1, 2] } },
    });
  });

  it('writes attributes as UML properties', () => {
    expect(attribute('id')).toMatchObject({ type: 'UUID', multiplicity: '1', isID: true });
    expect(attribute('state')).toMatchObject({ type: 'State', defaultValue: 'NEW' });
    expect(attribute('tags')).toMatchObject({ type: 'email', multiplicity: '0..*' });
    expect(attribute('country')).toMatchObject({ type: 'country', defaultValue: false });
    expect(order.nestedClassifiers!.find((n) => n.name === 'State')!.ownedLiterals).toEqual(['NEW', 'PAID', 'LOST']);
  });

  it('tells the embedded class from an inline type with the same name', () => {
    expect(attribute('address').type).toBe('Address'); // the type nested in Order
    expect(attribute('billing')).toMatchObject({ type: 'shop::Address', aggregation: 'composite' });
  });

  it('types each association end by the class it leads to', () => {
    const ends = (converted.model.packages.find((p) => p.path === 'shop')!.packagedElements.find((e) => e.id === 'rel-1') as UmlAssociation).memberEnds;
    expect(ends).toEqual([
      { name: 'invoices', type: 'Invoice', multiplicity: '1..*', aggregation: 'composite' },
      { name: 'order', type: 'Order', multiplicity: '1', appliedStereotypes: { 'retail::Lot2': {}, 'project::Pii': {} } },
    ]);
  });

  it('refers to classes in other packages by qualified name', () => {
    expect(find(converted.model, 'shop::archive'.replace('::', '/'), 'Order').generalizations).toEqual(['shop::Order']);
    expect(order.generalizations).toEqual(['Document']);
  });

  it('uses a final state only where nothing leaves it', () => {
    const states = order.ownedBehaviors![0].subvertices;
    expect(states.find((s) => s.name === 'LOST')!.metaclass).toBe('FinalState');
    expect(states.find((s) => s.name === 'DONE')).toMatchObject({ metaclass: 'State', appliedStereotypes: { 'dico::Terminal': {} } });
  });

  it('reports what was already broken, and nothing else', () => {
    const errors = converted.problems.filter((p) => p.severity === 'error').map((p) => p.message);
    expect(errors).toEqual(expect.arrayContaining([
      "has type '#gone', which can't be found", "calls operation '#act-9', which can't be found", "has type 'geometry', which can't be found",
    ]));
    expect(errors).toHaveLength(3);
    expect(converted.notes.join('\n')).toContain("stereotype 'missing'");
  });

  it('writes files that parse to the same model', () => {
    const again = umlToDictionary(converted.files);
    expect(again.model).toEqual(converted.model);
    expect(differences(sorted(readDictionary(asFiles(dense())).project), sorted(readDictionary(again.files).project))).toEqual([]);
  });

  it('keeps or reports an unknown key anywhere', () => {
    const silent: string[] = [];
    const places: Array<Array<string | number>> = [];
    const collect = (v: unknown, at: Array<string | number>): void => {
      if (Array.isArray(v)) v.forEach((x, i) => collect(x, [...at, i]));
      else if (v && typeof v === 'object') {
        places.push(at);
        Object.entries(v).forEach(([k, x]) => collect(x, [...at, k]));
      }
    };
    Object.entries(dense()).forEach(([file, content]) => collect(content, [file]));
    expect(places.length).toBeGreaterThan(100);
    for (const place of places) {
      const project = dense();
      const target = place.reduce((v: any, k) => v[k], project) as Raw;
      target.zzUnknown = 'zzValue';
      let result: string;
      try {
        const c = dictionaryToUml(asFiles(project), 'dense');
        result = [...c.files.values(), ...c.losses, ...c.notes].join('\n');
      } catch (e) {
        result = `zzUnknown ${(e as Error).message}`; // refusing is not silent
      }
      if (!result.includes('zzUnknown')) silent.push(place.join(' / '));
    }
    expect(silent).toEqual([]);
  }, 60_000);

  it('converts the earlier version of the bundled sample without loss', () => {
    const root = path.resolve(__dirname, 'fixtures/eshop');
    const files: ProjectFiles = new Map();
    const walk = (dir: string) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).forEach((e) => {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) walk(rel);
      else if (/\.(yaml|json)$/.test(e.name)) files.set(rel, fs.readFileSync(path.join(root, rel), 'utf8'));
    });
    walk('');
    const sample = dictionaryToUml(files, 'eshop');
    expect(sample.losses).toEqual([]);
    expect(sample.problems.filter((p) => p.severity === 'error')).toEqual([]);
  });
});

it('says what the conversion leaves out', () => {
  const end = (extra: object) => ({ entity: 'a', cardinality: 'one', ...extra });
  const { notes } = readDictionary(asFiles({
    'dico.config.json': { version: 1 },
    'shop/package.yaml': { name: 'shop' },
    'shop/a.yaml': { entities: [{ uuid: 'a', name: 'A', attributes: [] }], rules: { r1: {} }, cases: [], perspectives: [] },
    'shop/r.yaml': { relationships: [{ uuid: 'r', ends: [end({ role: 'x', name: 'y' }), end({ multiplicity: '0..n' }), end({})] }] },
  } as never));
  const text = notes.join('\n');
  for (const part of ["`rules` isn't a list", "`perspectives` isn't read", 'only its first two ends', "the name 'y'", "'0..n' is no multiplicity"]) expect(text).toContain(part);
});
