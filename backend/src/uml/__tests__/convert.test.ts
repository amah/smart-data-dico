import fs from 'fs';
import path from 'path';
import YAML from 'yaml';
import { dictionaryToUml, umlToDictionary } from '../convert.js';
import type { ProjectFiles, Raw } from '../dictionaryFormat.js';
import { differences, readDictionary, sorted } from '../dictionaryFormat.js';
import type { UmlAssociation, UmlClassifier } from '../types.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A small project using every feature of the earlier format, in its odd spellings too. */
function dense(): Record<string, any> {
  return {
    'dico.config.json': {
      version: 1, profiles: ['ddd'], hideRules: [{ match: 'entityName', pattern: 'tmp*' }],
      types: [
        { name: 'email', basedOn: 'string', validation: { format: 'email' } },
        { name: 'status', basedOn: 'string', domain: { kind: 'enum', values: ['A', 'B'] } },
        { name: 'country', basedOn: 'string', domain: { kind: 'reference', source: 'iso' } },
      ],
    },
    'rules.yaml': [{ uuid: 'r-global', name: 'global-rule', description: 'G', severity: 'info', enforcement: 'advisory', scope: 'global', targets: [{ kind: 'entity', uuid: id(1), packageName: 'shop' }] }],
    '.dico/schemas/package.yaml': { name: '.dico/schemas' },
    '.dico/schemas/pii.entity.yaml': {
      entities: [{
        uuid: id(90), name: 'pii', stereotype: 'metadata-schema', metadata: [{ name: 'appliesTo', value: 'attribute' }, { name: 'displayName', value: 'PII' }],
        attributes: [{ uuid: id(91), name: 'category', type: 'enum', required: true, validation: { enumValues: ['direct', 'indirect'] } }],
      }],
    },
    '.dico/stereotypes.yaml': [{ id: 'old-one', name: 'Old one', appliesTo: 'entity', metadataDefinitions: [{ name: 'level', type: 'enum', enum: [1, { value: 2, label: 'Two' }] }] }],
    '.dico/profiles/retail.yaml': {
      name: 'retail', extends: 'ddd',
      stereotypes: [
        { name: 'priced-aggregate', specializes: 'aggregate-root', properties: [{ name: 'currency', type: 'string', required: true }], notation: { badge: 'PA' } },
        { name: 'lot-2', appliesTo: 'Property', properties: [{ name: 'parts', type: 'object', fields: [{ name: 'size', type: 'number' }] }] },
      ],
    },
    'shop/package.yaml': { id: 'shop', name: 'The shop', type: 'microservice', metadata: [{ name: 'team', value: 'sales' }] },
    'shop/model.model.yaml': {
      entities: [
        {
          uuid: id(1), name: 'Order', stereotype: 'priced-aggregate', status: 'approved', extends: ['Document'], implements: [id(4)],
          metadata: [
            { name: 'currency', value: 'EUR' }, { name: 'bounded-context', value: 'sales' }, { name: 'physical.tableName', value: 'orders' },
            { name: 'orm.cascadeAll', value: true }, { name: 'legacy', value: { a: [1, 2] }, severity: 'warning' }, { name: 'legacy', value: 'again' },
          ],
          attributes: [
            { uuid: id(10), name: 'id', type: 'uuid', required: true, metadata: [{ name: 'isPrimaryKey', value: true }, { name: 'physical.columnName', value: 'order_id' }] },
            { uuid: id(11), name: 'state', type: 'enum', required: true, defaultValue: 'NEW', validation: { enumValues: ['NEW', 'PAID', 'LOST'] } },
            { uuid: id(12), name: 'address', type: 'object', properties: { city: { uuid: id(13), type: 'string', required: true }, geo: { uuid: id(14), type: 'object', properties: [{ uuid: id(15), name: 'lat', type: 'number' }] } } },
            { uuid: id(16), name: 'billing', type: 'object', metadata: [{ name: 'orm.embedded', value: true }, { name: 'orm.javaType', value: 'Address' }] },
            { uuid: id(17), name: 'tags', type: 'array', required: true, items: { uuid: id(18), name: 'tag', type: 'email', validation: { maxLength: 5 } } },
            { uuid: id(19), name: 'grid', type: 'array', items: { type: 'array', items: { type: 'number' } } },
            { uuid: id(20), name: 'lines', type: 'array', items: { name: 'line', type: 'object', required: true, properties: [{ uuid: id(21), name: 'qty', type: 'integer' }] } },
            { uuid: id(22), name: 'country', type: 'country', unique: true, maxLength: 2, examples: ['FR'], defaultValue: false },
            { uuid: id(23), name: 'odd', type: 'geometry', validation: { srid: 4326 } },
            { uuid: id(24), name: 'at', type: 'date-time' },
          ],
          constraints: [
            { kind: 'check', name: 'positive', expression: 'total > 0' }, { kind: 'index', columns: ['a', 'b'] }, { kind: 'unique', columns: ['a'] },
            { kind: 'foreignKey', columns: ['c'], references: { table: 't', columns: ['id'], onDelete: 'CASCADE' } },
          ],
          rules: [{ uuid: 'r-1', name: 'needs-id', description: 'D', severity: 'error', enforcement: 'save', scope: 'entity', entityUuid: id(1), targets: [{ kind: 'attribute', uuid: id(10), entityUuid: id(1) }, { kind: 'relationship', uuid: 'rel-1' }], expression: { language: 'jexl', body: 'id != null' } }],
          reviewComments: [{ id: 'c-1', author: 'x', timestamp: 't', message: 'Why?', resolved: false }],
        },
        { uuid: id(2), name: 'Document', isAbstract: true, attributes: [] },
        { uuid: id(3), name: 'Address', metadata: [{ name: 'orm.embeddable', value: true }], attributes: [{ uuid: id(30), name: 'street', type: 'string' }] },
        { uuid: id(4), name: 'Payable', kind: 'interface', attributes: [] },
        { uuid: id(5), name: 'Currency', kind: 'enumeration', literals: [{ name: 'EUR', description: 'Euro' }, { name: 'USD' }], attributes: [] },
        { uuid: id(6), name: 'Invoice', stereotype: 'missing', metadata: [{ name: 'orm.extends', value: 'Document' }], attributes: [] },
      ],
      relationships: [
        { uuid: 'rel-1', ends: [{ entity: id(1), cardinality: 'one', role: 'invoices', stereotype: 'composition' }, { entity: id(6), multiplicity: '1..*', role: 'order' }], metadata: [{ name: 'orm.fetch', value: 'LAZY' }] },
        { uuid: 'rel-2', type: 'lineage', source: { entity: id(6), cardinality: 'many', name: 'person', referenceAttributes: ['a'] }, target: { entity: id(40), cardinality: 'one' } },
        { uuid: 'rel-3', ends: [{ entity: 'gone', cardinality: 'one' }, { entity: id(1), cardinality: 'many' }] },
      ],
      rules: [{ uuid: 'r-2', name: 'on-package', description: 'P', severity: 'warning', enforcement: 'process', scope: 'package', packageName: 'shop', targets: [{ kind: 'entity', uuid: 'shop' }], tags: ['x'], metadata: [{ name: 'process-stage-field', value: 'f' }] }],
      cases: [{ uuid: 'case-1', name: 'Order', rootEntities: [id(1), id(40)], maxDepth: 3, nodes: [{ path: 'Order/user', exclude: true }], rules: [{ uuid: 'r-3', name: 'in-case', description: 'C', severity: 'info', enforcement: 'save', scope: 'case', caseUuid: 'case-1', targets: [{ kind: 'case-node', uuid: 'case-1', casePath: 'Order/user' }] }] }],
      events: [
        { uuid: 'ev-1', name: 'order.paid', ownerRef: id(1), payload: [{ uuid: 'p-1', name: 'amount', type: 'number', required: true }, { uuid: 'p-2', name: 'kind', type: 'enum', validation: { enumValues: ['X'] } }] },
        { uuid: 'ev-2', name: 'tick' },
      ],
      actions: [
        {
          uuid: 'act-1', name: 'pay', ownerRef: id(1), actionKind: 'command', internal: true, returns: { type: 'Order', description: 'It' },
          params: [{ name: 'amount', type: 'number', required: true }, { name: 'who', type: 'Person' }],
          flow: [
            { kind: 'assign', target: 'state', value: 'PAID' }, { kind: 'emitEvent', name: 'other', eventRef: 'ev-1' }, { kind: 'emitEvent', name: 'loose' },
            { kind: 'wait', for: 'tick', eventRef: 'ev-2' }, { kind: 'wait', for: 'PT5M' }, { kind: 'invokeAction', actionRef: 'act-9' },
            { kind: 'branch', when: 'x', then: [{ kind: 'invokeAction', actionRef: 'act-2' }], else: [{ kind: 'callExternal', target: 'y', args: { a: 'b' } }] }, { kind: 'sing', loud: true },
          ],
        },
        { uuid: 'act-2', name: 'find', ownerRef: id(1), actionKind: 'query' },
        { uuid: 'act-3', name: 'lost', ownerRef: 'nobody' },
      ],
      stateMachines: [{
        uuid: 'sm-1', name: 'life', ownerRef: id(1), stateAttribute: 'state', initialState: 'initial',
        states: [{ name: 'initial' }, { name: 'LOST', terminal: true, description: 'gone' }, { name: 'PAID' }, { name: 'DONE', terminal: true }],
        transitions: [{ uuid: 't-1', from: '*', to: 'LOST', on: 'lose', guard: 'g', invoke: ['act-1'] }, { uuid: 't-2', from: 'DONE', to: 'PAID', on: 'undo' }],
      }],
    },
    'shop/archive/package.yaml': { name: 'archive' },
    'shop/archive/Order.model.yaml': { entities: [{ uuid: id(50), name: 'Order', extends: [id(1)], attributes: [] }] },
    'people/package.yaml': { name: 'people' },
    'people/Person.model.yaml': { entities: [{ uuid: id(40), name: 'Person', attributes: [{ uuid: id(41), name: 'mail', type: 'email' }] }] },
  };
}

const asFiles = (project: Record<string, any>): ProjectFiles =>
  new Map(Object.entries(project).map(([file, content]) => [file, file.endsWith('.json') ? JSON.stringify(content) : YAML.stringify(content)]));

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
      { name: 'order', type: 'Order', multiplicity: '1' },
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

  it('converts the bundled sample without loss', () => {
    const root = path.resolve(__dirname, '../../../../samples/eshop');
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
