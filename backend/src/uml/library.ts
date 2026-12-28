/**
 * What every UML model here can use without declaring it: primitive types and
 * the library profiles. The profiles turn what used to be loose metadata
 * (`physical.*`, `orm.*`, `system.*`) and separate keys (`validation`,
 * `constraints`, `status`) into stereotypes with typed properties.
 */
import { ORM_VOCABULARY, type OrmScope } from '../models/ormVocabulary.js';
import type { UmlClassifier, UmlProfile, UmlProperty, UmlStereotype } from './types.js';

/** Dictionary type → UML primitive. */
export const PRIMITIVE_OF: Record<string, string> = {
  string: 'String', number: 'Real', integer: 'Integer', boolean: 'Boolean',
  date: 'Date', time: 'Time', datetime: 'DateTime', 'date-time': 'DateTimeISO', timestamp: 'Timestamp',
  duration: 'Duration', uuid: 'UUID', object: 'Object', enum: 'Enum', flag: 'Flag', rule: 'Rule', any: 'Any',
};
export const DICTIONARY_TYPE_OF: Record<string, string> = Object.fromEntries(Object.entries(PRIMITIVE_OF).map(([k, v]) => [v, k]));

const p = (name: string, type: string, multiplicity = '0..1'): UmlProperty => ({ name, type, multiplicity });
const s = (name: string, on: string, description: string, ownedAttributes: UmlProperty[] = []): UmlStereotype =>
  ({ name, extends: on, description, ownedAttributes });

const ORM_TYPE: Record<string, string> = { int: 'Integer', flag: 'Boolean' };
const orm = (scope: OrmScope): UmlProperty[] => ORM_VOCABULARY[scope]
  .filter((d) => d.key !== 'orm.extends') // a generalization
  // Cascade is either a list or comma-separated text.
  .map((d) => ({ ...p(d.key.slice(4), d.kind === 'enumList' ? 'Any' : ORM_TYPE[d.kind] ?? 'String'), description: d.mapsTo }));

export const LIBRARY_PROFILES: readonly UmlProfile[] = [
  {
    name: 'persistence', label: 'Persistence', description: 'How the model is stored: tables, columns and object-relational mapping.',
    stereotypes: [
      s('Table', 'Classifier', 'The database table.', [p('name', 'String'), p('schema', 'String')]),
      s('Column', 'Property', 'The database column.', [
        p('name', 'String'), p('type', 'String'), p('nullable', 'Boolean'), p('unique', 'Boolean'), p('isForeignKey', 'Boolean'),
        p('generated', 'Any'), p('identity', 'Any'), p('autoIncrement', 'Any'),
      ]),
      s('MappedClass', 'Classifier', 'Object-relational mapping of a class.', orm('entity')),
      s('MappedProperty', 'Property', 'Object-relational mapping of an attribute.', orm('attribute')),
      s('MappedAssociation', 'Association', 'Object-relational mapping of an association.', [...orm('relationship'), p('constraintName', 'String')]),
      s('AssociationKey', 'Property', 'Attributes an association end is matched on.', [p('attributes', 'String', '1..*')]),
      s('UniqueKey', 'Constraint', 'Unique constraint.', [p('columns', 'String', '1..*')]),
      s('Check', 'Constraint', 'Check constraint. The SQL is its specification.'),
      s('ForeignKey', 'Constraint', 'Foreign key.', [
        p('columns', 'String', '1..*'), p('table', 'String', '1'), p('referencedColumns', 'String', '1..*'), p('onDelete', 'String'), p('onUpdate', 'String'),
      ]),
      // UML has no index; it lives with the constraints as it did before.
      s('Index', 'Constraint', 'Database index.', [p('columns', 'String', '1..*')]),
    ],
  },
  {
    name: 'validation', label: 'Validation', description: 'What makes a single value acceptable.',
    stereotypes: [
      s('Text', 'Element', 'Limits on text.', [p('minLength', 'Integer'), p('maxLength', 'Integer'), p('pattern', 'String'), p('format', 'String')]),
      s('Number', 'Element', 'Limits on a number.', [p('minimum', 'Real'), p('maximum', 'Real'), p('precision', 'Integer'), p('scale', 'Integer')]),
      s('AllowedValues', 'Element', 'Accepted values, for a type that isn\'t an enumeration.', [p('values', 'String', '1..*')]),
      s('Collection', 'Property', 'Details of a property with several values.', [p('required', 'Boolean'), p('item', 'Object')]),
    ],
  },
  {
    name: 'governance', label: 'Governance', description: 'Who decided what, and how the model is kept correct.',
    stereotypes: [
      s('BusinessRule', 'Constraint', 'A rule set by the business.', [p('severity', 'String'), p('enforcement', 'String'), p('tags', 'String', '0..*')]),
      s('ProcessStage', 'Constraint', 'When a rule enforced by a process is checked: the moment the field gets the value.', [p('field', 'String', '1'), p('value', 'String')]),
      s('Lifecycle', 'Element', 'Review status and dates.', [p('status', 'String'), p('createdAt', 'String'), p('updatedAt', 'String')]),
      s('Review', 'Element', 'A review comment.', [p('author', 'String'), p('timestamp', 'String'), p('targetField', 'String'), p('resolved', 'Boolean')]),
      s('Documented', 'Property', 'Help for readers.', [p('examples', 'Any', '0..*')]),
      s('CodeList', 'Enumeration', 'Values taken from a published list.', [p('source', 'String')]),
      s('Reference', 'DataType', 'Values that come from somewhere else.', [p('source', 'String')]),
      s('Lineage', 'Association', 'Shows where data comes from, not a structural link.'),
      s('Unit', 'Package', 'What the package stands for.', [p('kind', 'String')]),
      s('TagSeverity', 'Element', 'Severity attached to tagged values.', [p('levels', 'Object')]),
    ],
  },
  {
    name: 'dico', label: 'Data dictionary', description: 'What only this tool uses.',
    stereotypes: [
      s('View', 'Element', 'How the element is shown.', [p('label', 'String'), p('hidden', 'Any'), p('hiddenReason', 'String'), p('hiddenAt', 'String'), p('style', 'String')]),
      s('Case', 'Package', 'A business view, starting from the imported elements.', [p('maxDepth', 'Integer'), p('nodes', 'Object', '0..*')]),
      s('TracksAttribute', 'StateMachine', 'The attribute that holds the current state.', [p('attribute', 'String', '1')]),
      s('AnyState', 'State', 'Groups the states that aren\'t final, so one transition can leave them all.'),
      s('Terminal', 'State', 'An end state that can still be left, which a UML FinalState can\'t.'),
      s('Preserved', 'Element', 'Keys of the earlier format with no UML meaning, kept as they were.'),
    ],
  },
];

export const LIBRARY_NAMES: ReadonlySet<string> = new Set(LIBRARY_PROFILES.map((x) => x.name));

export type MetadataScope = 'entity' | 'attribute' | 'relationship' | 'package' | 'rule';

const mapped = (prefix: string, stereotype: string, scope: OrmScope): Array<[string, string, string]> =>
  orm(scope).map((x) => [prefix + x.name, stereotype, x.name!]);

const VIEW: Array<[string, string, string]> = ['hidden', 'hiddenReason', 'hiddenAt', 'style'].map((k) => [`system.${k}`, 'dico::View', k]);

/** Reserved metadata name ↔ stereotype property, by kind of element. */
const RESERVED: Record<MetadataScope, Array<[string, string, string]>> = {
  entity: [['physical.tableName', 'persistence::Table', 'name'], ['physical.schema', 'persistence::Table', 'schema'], ...mapped('orm.', 'persistence::MappedClass', 'entity'), ...VIEW],
  attribute: [
    ['physical.columnName', 'persistence::Column', 'name'], ['physical.dbType', 'persistence::Column', 'type'],
    ...['nullable', 'generated', 'identity', 'autoIncrement'].map((k): [string, string, string] => [`physical.${k}`, 'persistence::Column', k]),
    ['isForeignKey', 'persistence::Column', 'isForeignKey'],
    ...mapped('orm.', 'persistence::MappedProperty', 'attribute'), ...VIEW,
  ],
  relationship: [['physical.constraintName', 'persistence::MappedAssociation', 'constraintName'], ...mapped('orm.', 'persistence::MappedAssociation', 'relationship'), ...VIEW],
  package: VIEW,
  rule: [['process-stage-field', 'governance::ProcessStage', 'field'], ['process-stage-value', 'governance::ProcessStage', 'value']],
};

export function tagOfMetadata(scope: MetadataScope, name: string): { stereotype: string; tag: string } | undefined {
  const found = RESERVED[scope].find(([key]) => key === name);
  return found && { stereotype: found[1], tag: found[2] };
}

export function metadataOfTag(scope: MetadataScope, stereotype: string, tag: string): string | undefined {
  return RESERVED[scope].find(([, st, t]) => st === stereotype && t === tag)?.[0];
}

export const PRIMITIVES: ReadonlyMap<string, UmlClassifier> = new Map(
  Object.values(PRIMITIVE_OF).map((name) => [name, { metaclass: 'DataType', name }]),
);
