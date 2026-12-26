/**
 * The subset of UML 2.5 this tool relies on. Names and specializations follow
 * the specification; intermediate metaclasses nothing here needs are left out.
 */
import type { StereotypeTarget } from '../models/EntitySchema.js';
import type { Metaclass } from './types.js';

export const UML = 'uml';
export const UML_VERSION = '2.5.1';

export const UML_METACLASSES: readonly Metaclass[] = [
  { name: 'Element', isAbstract: true, description: 'Anything in a model.' },
  { name: 'NamedElement', specializes: 'Element', isAbstract: true, description: 'An element with a name.', properties: [{ name: 'name', type: 'String', multiplicity: '0..1' }] },
  { name: 'Package', specializes: 'NamedElement', description: 'Groups elements and gives them a namespace.', storedAs: 'package', stereotypeTarget: 'package' },
  { name: 'Model', specializes: 'Package', description: 'The whole model, seen from one viewpoint.', storedAs: 'model', stereotypeTarget: 'model' },

  // Structure
  {
    name: 'Classifier', specializes: 'NamedElement', isAbstract: true, description: 'Classifies instances by their features.', storedAs: 'entities of any kind', stereotypeTarget: 'entity',
    properties: [{ name: 'isAbstract', type: 'Boolean' }, { name: 'generalization', type: 'Generalization', multiplicity: '0..*' }],
  },
  {
    name: 'Class', specializes: 'Classifier', description: 'A set of objects with the same features and semantics.', storedAs: 'entities', stereotypeTarget: 'entity',
    properties: [{ name: 'ownedAttribute', type: 'Property', multiplicity: '0..*' }, { name: 'ownedOperation', type: 'Operation', multiplicity: '0..*' }],
  },
  { name: 'Component', specializes: 'Class', description: 'A modular, replaceable part of a system.', storedAs: 'packagedElements (UML format only)' },
  { name: 'Artifact', specializes: 'Classifier', description: 'A file or other piece of information, such as what is built from components.', storedAs: 'packagedElements (UML format only)' },
  { name: 'Node', specializes: 'Class', description: 'Something artifacts can be deployed on.', storedAs: 'packagedElements (UML format only)' },
  { name: 'Device', specializes: 'Node', description: 'A physical machine.', storedAs: 'packagedElements (UML format only)' },
  { name: 'ExecutionEnvironment', specializes: 'Node', description: 'Software that runs what is deployed on it.', storedAs: 'packagedElements (UML format only)' },
  { name: 'Actor', specializes: 'Classifier', description: 'A role of somebody or something outside the system.', storedAs: 'packagedElements (UML format only)' },
  { name: 'UseCase', specializes: 'Classifier', description: 'What a system does that has value for an actor.', storedAs: 'packagedElements (UML format only)' },
  { name: 'Interface', specializes: 'Classifier', description: 'A set of features that a class can realize.', storedAs: 'entities with kind: interface', stereotypeTarget: 'entity' },
  { name: 'DataType', specializes: 'Classifier', description: 'Instances are identified only by their value.', storedAs: 'entities with kind: dataType', stereotypeTarget: 'entity', properties: [{ name: 'ownedAttribute', type: 'Property', multiplicity: '0..*' }] },
  { name: 'PrimitiveType', specializes: 'DataType', description: 'A data type without structure, such as a string.', storedAs: 'attribute types' },
  { name: 'Enumeration', specializes: 'DataType', description: 'A data type whose values are listed.', storedAs: 'entities with kind: enumeration', stereotypeTarget: 'entity' },
  {
    name: 'Property', specializes: 'NamedElement', description: 'An attribute of a classifier, or an end of an association.', storedAs: 'attributes', stereotypeTarget: 'attribute',
    properties: [{ name: 'type', type: 'Classifier', multiplicity: '0..1' }, { name: 'lower', type: 'Integer' }, { name: 'upper', type: 'UnlimitedNatural' }, { name: 'isID', type: 'Boolean' }, { name: 'aggregation', type: 'AggregationKind' }],
  },
  {
    name: 'Operation', specializes: 'NamedElement', description: 'A behaviour that can be requested from an instance.', storedAs: 'actions',
    properties: [{ name: 'ownedParameter', type: 'Parameter', multiplicity: '0..*' }],
  },
  { name: 'Parameter', specializes: 'NamedElement', description: 'An argument or result of an operation.', storedAs: 'actions[].params' },

  // Relationships
  { name: 'Relationship', specializes: 'Element', isAbstract: true, description: 'A connection between elements.' },
  {
    name: 'Association', specializes: 'Classifier', description: 'A semantic link between classifiers.', storedAs: 'relationships', stereotypeTarget: 'relationship',
    properties: [{ name: 'memberEnd', type: 'Property', multiplicity: '2..*' }],
  },
  { name: 'CommunicationPath', specializes: 'Association', description: 'Two nodes that can exchange messages.', storedAs: 'packagedElements (UML format only)' },
  {
    name: 'Generalization', specializes: 'Relationship', description: 'From a specific classifier to a more general one.', storedAs: 'extends, on the entity',
    properties: [{ name: 'general', type: 'Classifier' }, { name: 'specific', type: 'Classifier' }],
  },
  { name: 'Dependency', specializes: 'Relationship', description: 'One element needs another to be complete.' },
  { name: 'Realization', specializes: 'Dependency', description: 'One element implements what another specifies.', storedAs: 'implements, on the entity' },

  // Behaviour
  { name: 'Signal', specializes: 'Classifier', description: 'Something sent between objects that triggers a reaction.', storedAs: 'events' },
  { name: 'StateMachine', specializes: 'NamedElement', description: 'The states of an instance and how it moves between them.', storedAs: 'stateMachines' },
  { name: 'State', specializes: 'NamedElement', description: 'A situation during which a condition holds.', storedAs: 'stateMachines[].states' },
  { name: 'Transition', specializes: 'NamedElement', description: 'A move from one state to another.', storedAs: 'stateMachines[].transitions' },
  { name: 'Constraint', specializes: 'NamedElement', description: 'A condition the constrained elements must meet.', storedAs: 'rules' },
];

const byName = new Map(UML_METACLASSES.map((m) => [m.name, m]));

export function getMetaclass(name: string): Metaclass | undefined {
  return byName.get(name);
}

/** True when `name` is `ancestor` or specializes it. */
export function isKindOf(name: string, ancestor: string): boolean {
  for (let m = byName.get(name); m; m = m.specializes ? byName.get(m.specializes) : undefined) {
    if (m.name === ancestor) return true;
  }
  return false;
}

/** The dictionary's stereotype targets, in UML terms. */
export const METACLASS_OF_TARGET: Record<StereotypeTarget, string> = {
  package: 'Package',
  entity: 'Classifier', // an entity can be of any kind
  attribute: 'Property',
  relationship: 'Association',
  model: 'Model',
};
