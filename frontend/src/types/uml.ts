/**
 * UML elements as the server sends them for display: the core model
 * (`backend/src/uml/types.ts`) with the names that refer to other elements
 * replaced by what they mean (`backend/src/uml/reader.ts`).
 */

/** Stereotype (`profile::Name`) → its tagged values. */
export type AppliedStereotypes = Record<string, Record<string, unknown>>;

/** What a name stands for. Only `name` is there when nothing has that name. */
export interface TypeRef {
  name: string;
  id?: string;
  metaclass?: string;
  package?: string;
  /** The classifier it is nested in. */
  owner?: string;
}

export interface UmlElement {
  id?: string;
  name?: string;
  description?: string;
  appliedStereotypes?: AppliedStereotypes;
}

export interface UmlProperty extends UmlElement {
  type?: TypeRef;
  /** `1` when omitted. */
  multiplicity?: string;
  isID?: boolean;
  aggregation?: 'none' | 'shared' | 'composite';
  defaultValue?: unknown;
}

export interface UmlConstraint extends UmlElement {
  specification?: string | { language: string; body: string };
}

/** One step of an operation's activity. They run in the order given. */
export type UmlAction =
  | { metaclass: 'AddStructuralFeatureValueAction'; feature: string; value: unknown }
  | { metaclass: 'SendSignalAction'; signal?: TypeRef; signalName?: string }
  | { metaclass: 'AcceptEventAction'; signal?: TypeRef; event?: string }
  | { metaclass: 'CallOperationAction'; operation: TypeRef }
  | { metaclass: 'CallBehaviorAction'; behavior: string; arguments?: Record<string, unknown> }
  | { metaclass: 'ConditionalNode'; test: string; then: UmlAction[]; else?: UmlAction[] }
  | { metaclass: 'OpaqueAction'; body: unknown };

export interface UmlVertex extends UmlElement {
  metaclass: 'State' | 'FinalState' | 'Pseudostate';
  /** States inside this one. */
  subvertices?: UmlVertex[];
}

export interface UmlTransition extends UmlElement {
  source: string;
  target: string;
  trigger?: string;
  guard?: string;
  /** Operations called when it is taken. */
  effect?: TypeRef[];
}

export interface UmlStateMachine extends UmlElement {
  metaclass: 'StateMachine';
  subvertices: UmlVertex[];
  transitions?: UmlTransition[];
}

export interface UmlOperation extends UmlElement {
  visibility?: 'public' | 'private';
  isQuery?: boolean;
  ownedParameters?: Array<UmlElement & { type?: TypeRef; direction?: 'in' | 'return'; multiplicity?: string }>;
  method?: UmlAction[];
}

export interface UmlLiteral {
  name: string;
  description?: string;
  label?: string;
}

export interface UmlClassifier extends UmlElement {
  metaclass: 'Class' | 'Interface' | 'DataType' | 'Enumeration' | 'Signal';
  name: string;
  /** Path of the package it is in. */
  package: string;
  /** Ids of its stereotypes, the main one first. Library ones, such as `persistence::Table`, aren't listed. */
  stereotypes?: string[];
  isAbstract?: boolean;
  generalizations?: TypeRef[];
  interfaceRealizations?: TypeRef[];
  ownedAttributes?: UmlProperty[];
  ownedLiterals?: Array<string | UmlLiteral>;
  ownedOperations?: UmlOperation[];
  ownedBehaviors?: UmlStateMachine[];
  ownedRules?: UmlConstraint[];
  nestedClassifiers?: UmlClassifier[];
}

export interface UmlAssociation extends UmlElement {
  package: string;
  stereotypes?: string[];
  /** Each is typed by the classifier it leads to; the first belongs to the second's type. */
  memberEnds: [UmlProperty, UmlProperty];
}

export interface DiagramModel {
  /** Packages in scope, including empty ones. */
  packages: string[];
  classifiers: UmlClassifier[];
  associations: UmlAssociation[];
}

/** The packages, what is in them, and which ones depend on which. */
export interface PackageOverview {
  packages: Array<{
    path: string;
    id?: string;
    description?: string;
    classifiers: Array<{ id?: string; name: string }>;
    cases: Array<{ id?: string; name: string }>;
  }>;
  dependencies: PackageDependency[];
}

export interface PackageDependency {
  from: string;
  to: string;
  count: number;
  /** Which element uses which one there. Not all of them when there are many. */
  uses: Array<{ kind: 'association' | 'generalization' | 'realization' | 'type' | 'behavior'; from: string; to: string }>;
}

/** One classifier and what refers to it. */
export interface ClassifierDetail {
  classifier: UmlClassifier;
  /** Every association it takes part in, whichever package has it. */
  associations: UmlAssociation[];
  /** Classifiers that extend or implement it. */
  specializations: TypeRef[];
  /** Attributes of other classifiers that have it as their type. */
  usedBy: Array<{ classifier: TypeRef; attribute: string }>;
}

/** A property of a stereotype. */
export interface TagDefinition {
  name: string;
  label?: string;
  type: string;
  multiplicity: string;
  description?: string;
  /** The only values it takes. */
  values?: string[];
  /** The lowest number it takes. */
  minimum?: number;
}

/** A stereotype that can be applied, with the properties it inherits (`backend/src/uml/definitions.ts`). */
export interface StereotypeDefinition {
  /** `persistence::Table`. */
  key: string;
  id: string;
  profile: string;
  profileLabel: string;
  name: string;
  label?: string;
  description?: string;
  metaclasses: string[];
  showInDiagrams: boolean;
  /** Holds metadata nobody defined: a value can have any name. */
  isFree: boolean;
  isLibrary: boolean;
  properties: TagDefinition[];
}

export interface StereotypeList {
  /** False for a project in the earlier format. */
  canEdit: boolean;
  /** The stereotype for metadata without a definition, by kind of element. It may not exist yet. */
  freeKeys: Record<'classifier' | 'property' | 'association', string>;
  stereotypes: StereotypeDefinition[];
}

/** `null` removes a stereotype, or one of its values. */
export type StereotypePatch = Record<string, Record<string, unknown> | null>;

/** What changes in a classifier. An absent key stays. */
export interface ClassifierPatch {
  metaclass?: UmlClassifier['metaclass'];
  isAbstract?: boolean;
  generalizations?: string[];
  interfaceRealizations?: string[];
  ownedLiterals?: UmlLiteral[];
  appliedStereotypes?: StereotypePatch;
}
