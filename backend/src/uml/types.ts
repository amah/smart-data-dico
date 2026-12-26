/**
 * The UML core model. Names follow the UML 2.5.1 specification; the YAML
 * files (`umlFiles.ts`) carry these same shapes, so what is on disk is what is
 * in memory. See `docs/uml-format.md`.
 *
 * Elements refer to each other by name (`Order`, `user-service::User`,
 * `Order::status`), or by id with a leading `#`. `names.ts` resolves both.
 */
import type { Notation } from '../metamodel/types.js';
import type { DiagramShape } from '../services/dicoConfigService.js';

/** Stereotype (`profile::Name`) → its tagged values. */
export type AppliedStereotypes = Record<string, Record<string, unknown>>;

export interface UmlElement {
  id?: string;
  name?: string;
  /** Shorthand for a UML Comment owned by the element. */
  description?: string;
  appliedStereotypes?: AppliedStereotypes;
}

export type Aggregation = 'none' | 'shared' | 'composite';

/** An attribute of a classifier, or an end of an association. */
export interface UmlProperty extends UmlElement {
  type?: string;
  /** `1` when omitted, as in UML. */
  multiplicity?: string;
  isID?: boolean;
  aggregation?: Aggregation;
  defaultValue?: unknown;
}

/** `language` is left out for plain text. */
export type UmlExpression = string | { language: string; body: string };

export interface UmlConstraint extends UmlElement {
  specification?: UmlExpression;
  constrainedElements?: string[];
}

export interface UmlComment {
  id?: string;
  body: string;
  appliedStereotypes?: AppliedStereotypes;
}

export interface UmlLiteral {
  name: string;
  description?: string;
  label?: string;
  /** Only when the value isn't the name itself, e.g. a number. */
  value?: unknown;
}

export interface UmlParameter extends UmlElement {
  type?: string;
  direction?: 'in' | 'return';
  multiplicity?: string;
}

/** One action of an operation's activity. They run in the order given. */
export type UmlAction =
  | { metaclass: 'AddStructuralFeatureValueAction'; feature: string; value: unknown }
  | { metaclass: 'SendSignalAction'; signal?: string; signalName?: string }
  | { metaclass: 'AcceptEventAction'; signal?: string; event?: string }
  | { metaclass: 'CallOperationAction'; operation: string }
  | { metaclass: 'CallBehaviorAction'; behavior: string; arguments?: Record<string, unknown> }
  | { metaclass: 'ConditionalNode'; test: string; then: UmlAction[]; else?: UmlAction[] }
  | { metaclass: 'OpaqueAction'; body: unknown };

export interface UmlOperation extends UmlElement {
  visibility?: 'public' | 'private';
  isQuery?: boolean;
  ownedParameters?: UmlParameter[];
  method?: UmlAction[];
}

export interface UmlVertex extends UmlElement {
  metaclass: 'State' | 'FinalState' | 'Pseudostate';
  kind?: 'initial';
  /** Substates, for a composite state. */
  subvertices?: UmlVertex[];
}

export interface UmlTransition extends UmlElement {
  source: string;
  target: string;
  trigger?: string;
  guard?: string;
  /** Operations called when the transition is taken. */
  effect?: string[];
}

export interface UmlStateMachine extends UmlElement {
  metaclass: 'StateMachine';
  subvertices: UmlVertex[];
  transitions?: UmlTransition[];
}

export const CLASSIFIERS = ['Class', 'Interface', 'DataType', 'Enumeration', 'Signal'] as const;

export interface UmlClassifier extends UmlElement {
  metaclass: (typeof CLASSIFIERS)[number];
  name: string;
  isAbstract?: boolean;
  generalizations?: string[];
  interfaceRealizations?: string[];
  ownedAttributes?: UmlProperty[];
  ownedLiterals?: Array<string | UmlLiteral>;
  ownedOperations?: UmlOperation[];
  ownedBehaviors?: UmlStateMachine[];
  ownedRules?: UmlConstraint[];
  nestedClassifiers?: UmlClassifier[];
  ownedComments?: UmlComment[];
}

export interface UmlAssociation extends UmlElement {
  /** A communication path is an association between nodes. */
  metaclass: 'Association' | 'CommunicationPath';
  /** Each end is typed by the classifier it leads to; the first belongs to the second's type. */
  memberEnds: [UmlProperty, UmlProperty];
}

/** A package inside a package: a business view, holding imports instead of its own elements. */
export interface UmlView extends UmlElement {
  metaclass: 'Package';
  name: string;
  elementImports?: string[];
  ownedRules?: UmlConstraint[];
}

export const SYSTEM_METACLASSES = ['Actor', 'UseCase', 'Component', 'Artifact', 'Node', 'Device', 'ExecutionEnvironment'] as const;
export type SystemMetaclass = (typeof SYSTEM_METACLASSES)[number];

/** The use case it is in adds to `extendedCase`, at that point of it and when the condition is met. */
export interface UmlExtend { extendedCase: string; extensionPoint?: string; condition?: string }

/** What is around the classes. `system.ts` says which of these keys each metaclass has. */
export interface UmlSystemElement extends UmlElement {
  metaclass: SystemMetaclass;
  name: string;
  isAbstract?: boolean;
  generalizations?: string[];
  /** Of a use case: the components it is about, what it always does as well, and what it adds to. */
  subjects?: string[];
  includes?: string[];
  extends?: UmlExtend[];
  extensionPoints?: string[];
  /** Of a component: interfaces, and the classes that implement it. */
  provided?: string[];
  required?: string[];
  realizations?: string[];
  /** Of an artifact: the components in it. */
  manifestations?: string[];
  /** Of a node: the artifacts on it. */
  deployments?: string[];
}

export type PackagedElement = UmlClassifier | UmlAssociation | UmlView | UmlSystemElement;

export interface UmlPackage extends UmlElement {
  /** Folder of the package: `order-service`, `order-service/archive`. */
  path: string;
  ownedRules?: UmlConstraint[];
  packagedElements: PackagedElement[];
}

export interface UmlStereotype extends UmlElement {
  name: string;
  /** Short id used by the app's lists and style rules, when it can't be worked out from the name. */
  alias?: string;
  label?: string;
  domain?: string;
  isAbstract?: boolean;
  /** UML metaclass it extends. Inherited when it specializes another stereotype. */
  extends?: string;
  generalizations?: string[];
  /** False for one that only adds data, such as a security level: diagrams leave it out. Inherited; true by default. */
  showInDiagrams?: boolean;
  ownedAttributes?: UmlProperty[];
  notation?: Notation;
}

export interface UmlProfile {
  name: string;
  label?: string;
  version?: string;
  description?: string;
  /** Profiles whose stereotypes this one can specialize. */
  imports?: string[];
  /**
   * Set by the converter: `stereotypes` holds the project's own definitions,
   * `metadata` defines custom metadata nobody had defined.
   */
  origin?: 'stereotypes' | 'metadata';
  stereotypes: UmlStereotype[];
  /** Outlines for the `shape` or `icon` of a notation. */
  shapes?: DiagramShape[];
  ownedTypes?: UmlClassifier[];
}

export interface UmlModel {
  name: string;
  /** Built-in profiles the model applies, e.g. `ddd`. The library ones always apply. */
  profileApplications: string[];
  /** Data types shared by all packages. */
  packagedElements: UmlClassifier[];
  ownedRules?: UmlConstraint[];
  packages: UmlPackage[];
  profiles: UmlProfile[];
  /** `dico.config.json` settings that aren't part of the model (hide rules, diagram styles). */
  settings: Record<string, unknown>;
}

export const isClassifier = (e: { metaclass?: string }): e is UmlClassifier =>
  (CLASSIFIERS as readonly string[]).includes(e.metaclass ?? '');

export const isSystemElement = (e: { metaclass?: string }): e is UmlSystemElement =>
  (SYSTEM_METACLASSES as readonly string[]).includes(e.metaclass ?? '');
