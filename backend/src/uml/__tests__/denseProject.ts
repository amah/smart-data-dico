/* eslint-disable @typescript-eslint/no-explicit-any -- files of any shape */
import YAML from 'yaml';
import type { ProjectFiles } from '../dictionaryFormat.js';

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A small project using every feature of the earlier format, in its odd spellings too. */
export function dense(): Record<string, any> {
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
        uuid: id(90), name: 'pii', stereotype: 'metadata-schema', metadata: [{ name: 'appliesTo', value: 'attribute' }, { name: 'displayName', value: 'PII' }, { name: 'showInDiagrams', value: false }],
        attributes: [{ uuid: id(91), name: 'category', type: 'enum', required: true, validation: { enumValues: ['direct', 'indirect'] } }],
      }],
    },
    '.dico/stereotypes.yaml': [{ id: 'old-one', name: 'Old one', appliesTo: 'entity', showInDiagrams: false, metadataDefinitions: [{ name: 'level', type: 'enum', enum: [1, { value: 2, label: 'Two' }] }] }],
    '.dico/profiles/retail.yaml': {
      name: 'retail', extends: 'ddd',
      shapes: [{ name: 'price-tag', label: 'Price tag', path: 'M0 0 H70 L100 50 L70 100 H0 Z' }],
      stereotypes: [
        { name: 'priced-aggregate', specializes: 'aggregate-root', properties: [{ name: 'currency', type: 'string', required: true }], notation: { badge: 'PA', shape: 'price-tag' } },
        { name: 'secured', appliesTo: 'Classifier', showInDiagrams: false, properties: [{ name: 'security-level', type: 'string' }] },
        { name: 'lot-2', appliesTo: 'Property', properties: [{ name: 'parts', type: 'object', fields: [{ name: 'size', type: 'number' }] }] },
      ],
    },
    'shop/package.yaml': { id: 'shop', name: 'The shop', type: 'microservice', metadata: [{ name: 'team', value: 'sales' }] },
    'shop/model.model.yaml': {
      entities: [
        {
          uuid: id(1), name: 'Order', stereotype: 'priced-aggregate', additionalStereotypes: ['secured', 'old-one'], status: 'approved', extends: ['Document'], implements: [id(4)],
          metadata: [
            { name: 'currency', value: 'EUR' }, { name: 'bounded-context', value: 'sales' }, { name: 'security-level', value: 'high' }, { name: 'level', value: 2 }, { name: 'physical.tableName', value: 'orders' },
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
        { uuid: id(6), name: 'Invoice', stereotype: 'secured', additionalStereotypes: ['missing', 'aggregate-root'], metadata: [{ name: 'orm.extends', value: 'Document' }], attributes: [] },
      ],
      relationships: [
        { uuid: 'rel-1', ends: [{ entity: id(1), cardinality: 'one', role: 'invoices', stereotype: 'composition' }, { entity: id(6), multiplicity: '1..*', role: 'order', stereotype: 'lot-2', additionalStereotypes: ['pii'] }], metadata: [{ name: 'orm.fetch', value: 'LAZY' }] },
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

export const asFiles = (project: Record<string, any>): ProjectFiles =>
  new Map(Object.entries(project).map(([file, content]) => [file, file.endsWith('.json') ? JSON.stringify(content) : YAML.stringify(content)]));
