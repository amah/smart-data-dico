/**
 * Reads a UML model for display: lists its elements with the package they are
 * in, and replaces the names that refer to other elements by what they mean,
 * so that nobody else has to look names up.
 */
import { stereotypesOf } from '../models/umlStructure.js';
import { profileToUml } from './fromDictionary.js';
import { LIBRARY_NAMES } from './library.js';
import { aClassifier, joinName, NameIndex, ofMetaclass, packageScope, type Named } from './names.js';
import { isSystemLink, linked, mapReferences } from './system.js';
import { BUILT_IN_PROFILES, stereotypeId } from './stereotypes.js';
import {
  isClassifier, isSystemElement, type AppliedStereotypes, type UmlAction, type UmlAssociation, type UmlClassifier, type UmlConstraint, type UmlModel, type UmlOperation,
  type UmlParameter, type UmlProperty, type UmlStateMachine, type UmlTransition, type UmlExtend, type UmlSystemElement,
} from './types.js';

/** What a name stands for. Only `name` is there when nothing has that name. */
export interface TypeRef {
  name: string;
  id?: string;
  metaclass?: string;
  package?: string;
  /** The classifier it is nested in. */
  owner?: string;
}

const anOperation = ofMetaclass('Operation');
const aSignal = ofMetaclass('Signal');

type Linked<T extends { type?: string }> = Omit<T, 'type'> & { type?: TypeRef };
export type LinkedProperty = Linked<UmlProperty>;
type Of<M extends UmlAction['metaclass']> = Extract<UmlAction, { metaclass: M }>;
/** An action with the signal or operation it names looked up. */
export type LinkedAction =
  | Of<'AddStructuralFeatureValueAction' | 'CallBehaviorAction' | 'OpaqueAction'>
  | (Omit<Of<'SendSignalAction'>, 'signal'> & { signal?: TypeRef })
  | (Omit<Of<'AcceptEventAction'>, 'signal'> & { signal?: TypeRef })
  | (Omit<Of<'CallOperationAction'>, 'operation'> & { operation: TypeRef })
  | (Omit<Of<'ConditionalNode'>, 'then' | 'else'> & { then: LinkedAction[]; else?: LinkedAction[] });
export type LinkedOperation = Omit<UmlOperation, 'ownedParameters' | 'method'> & { ownedParameters?: Array<Linked<UmlParameter>>; method?: LinkedAction[] };
export type LinkedStateMachine = Omit<UmlStateMachine, 'transitions'> & { transitions?: Array<Omit<UmlTransition, 'effect'> & { effect?: TypeRef[] }> };

type Replaced = 'generalizations' | 'interfaceRealizations' | 'ownedAttributes' | 'ownedOperations' | 'ownedBehaviors' | 'nestedClassifiers';
export interface LinkedClassifier extends Omit<UmlClassifier, Replaced> {
  package: string;
  /** Ids of the stereotypes from the project's and built-in profiles, the main one first. */
  stereotypes?: string[];
  generalizations?: TypeRef[];
  interfaceRealizations?: TypeRef[];
  ownedAttributes?: LinkedProperty[];
  ownedOperations?: LinkedOperation[];
  ownedBehaviors?: LinkedStateMachine[];
  nestedClassifiers?: LinkedClassifier[];
}

export interface LinkedAssociation extends Omit<UmlAssociation, 'memberEnds'> {
  package: string;
  stereotypes?: string[];
  /** Each is typed by the classifier it leads to. */
  memberEnds: [LinkedProperty, LinkedProperty];
}

type Lists = 'generalizations' | 'subjects' | 'includes' | 'provided' | 'required' | 'realizations' | 'manifestations' | 'deployments';
export type LinkedSystemElement = Omit<UmlSystemElement, Lists | 'extends'> & Partial<Record<Lists, TypeRef[]>> & {
  package: string;
  stereotypes?: string[];
  extends?: Array<Omit<UmlExtend, 'extendedCase'> & { extendedCase: TypeRef }>;
};

export interface Located<T> { element: T; package: string; scope: string }

/** Ids of the stereotypes applied to an element, leaving out the library ones and custom data. */
export class StereotypeIds {
  private readonly byKey = new Map<string, string>();
  private readonly generated: Set<string>;
  private readonly defined: Set<string>;

  constructor(model: UmlModel) {
    this.generated = new Set(model.profiles.filter((p) => p.origin === 'metadata').map((p) => p.name));
    for (const p of [...BUILT_IN_PROFILES.map(profileToUml), ...model.profiles]) {
      p.stereotypes.forEach((s) => this.byKey.set(`${p.name}::${s.name}`, stereotypeId(s)));
    }
    this.defined = new Set(this.byKey.values());
  }

  idOf(key: string): string | undefined {
    return this.byKey.get(key);
  }

  /** Whether somebody defined it, rather than being made up for custom data. */
  isDefined(key: string): boolean {
    return !this.generated.has(key.split('::')[0]);
  }

  private isOwn(key: string): boolean {
    return !LIBRARY_NAMES.has(key.split('::')[0]) && this.isDefined(key);
  }

  of(applied: AppliedStereotypes = {}): string[] {
    const ids = Object.keys(applied).filter((key) => this.isOwn(key)).map((key) => this.byKey.get(key) ?? key);
    const { stereotype, additionalStereotypes } = (applied['dico::Preserved'] ?? {}) as { stereotype?: string; additionalStereotypes?: string[] };
    // The kept ones say the order, and name those that aren't defined.
    const named = stereotypesOf({ stereotype, additionalStereotypes }).filter((id) => ids.includes(id) || !this.defined.has(id));
    return [...new Set([...named, ...ids])];
  }
}

export class ModelReader {
  readonly index: NameIndex;
  readonly stereotypes: StereotypeIds;
  /** Classes, interfaces, data types and enumerations directly in a package. */
  readonly classifiers: Array<Located<UmlClassifier>> = [];
  readonly associations: Array<Located<UmlAssociation>> = [];
  /** Actors, use cases, components, artifacts and nodes, and the links between them. */
  readonly systemElements: Array<Located<UmlSystemElement>> = [];
  readonly systemLinks: Array<Located<UmlAssociation>> = [];

  constructor(readonly model: UmlModel) {
    this.index = NameIndex.of(model);
    this.stereotypes = new StereotypeIds(model);
    for (const p of model.packages) {
      const at = { package: p.path, scope: packageScope(p.path) };
      for (const element of p.packagedElements) {
        if (isSystemElement(element)) this.systemElements.push({ element, ...at });
        else if (isSystemLink(element, at.scope, this.index)) this.systemLinks.push({ element: element as UmlAssociation, ...at });
        else if (element.metaclass === 'Association') this.associations.push({ element, ...at });
        else if (isClassifier(element) && element.metaclass !== 'Signal') this.classifiers.push({ element, ...at });
      }
    }
  }

  ref(name: string, scope: string, wanted = aClassifier): TypeRef {
    const found = this.index.resolve(name, scope, wanted);
    return found ? describe(found) : { name: name.replace(/^#/, '') };
  }

  /** The classifiers at both ends. Undefined for one that doesn't exist. */
  endsOf({ element, scope }: Located<UmlAssociation>): Array<string | undefined> {
    return element.memberEnds.map((end) => (end.type === undefined ? undefined : this.index.resolve(end.type, scope, aClassifier)?.element.id));
  }

  classifier({ element: c, package: path, scope }: Located<UmlClassifier>): LinkedClassifier {
    const at = joinName(scope, c.name);
    const refs = (names: string[] | undefined) => names?.map((n) => this.ref(n, scope));
    const { generalizations, interfaceRealizations, ownedAttributes, ownedOperations, ownedBehaviors, nestedClassifiers, ...own } = c;
    return defined({
      ...own,
      package: path,
      stereotypes: this.stereotypesOf(c.appliedStereotypes),
      generalizations: refs(generalizations),
      interfaceRealizations: refs(interfaceRealizations),
      ownedAttributes: ownedAttributes?.map((a) => this.typed(a, at)),
      ownedOperations: ownedOperations?.map((o) => defined({
        ...o, ownedParameters: o.ownedParameters?.map((p) => this.typed(p, at)), method: o.method?.map((a) => this.action(a, at)),
      })),
      ownedBehaviors: ownedBehaviors?.map((m) => defined({
        ...m, transitions: m.transitions?.map((t) => defined({ ...t, effect: t.effect?.map((o) => this.ref(o, at, anOperation)) })),
      })),
      nestedClassifiers: nestedClassifiers?.map((n) => this.classifier({ element: n, package: path, scope: at })),
    });
  }

  association({ element: a, package: path, scope }: Located<UmlAssociation>): LinkedAssociation {
    const [first, second] = a.memberEnds;
    return defined({ ...a, package: path, stereotypes: this.stereotypesOf(a.appliedStereotypes), memberEnds: [this.typed(first, scope), this.typed(second, scope)] });
  }

  systemElement({ element: e, package: path, scope }: Located<UmlSystemElement>): LinkedSystemElement {
    const linkedNames = mapReferences(e, (ref, wanted) => this.ref(ref, scope, wanted));
    return defined({ ...linkedNames, package: path, stereotypes: this.stereotypesOf(e.appliedStereotypes) } as unknown as LinkedSystemElement);
  }

  systemLink({ element: a, package: path, scope }: Located<UmlAssociation>): LinkedAssociation {
    const [first, second] = a.memberEnds.map(({ type, ...end }): LinkedProperty => (type === undefined ? end : { ...end, type: this.ref(type, scope, linked(a)) }));
    return defined({ ...a, package: path, stereotypes: this.stereotypesOf(a.appliedStereotypes), memberEnds: [first, second] });
  }

  /** The elements a constraint is about. */
  constrained(rule: UmlConstraint, scope: string): Named[] {
    return (rule.constrainedElements ?? []).flatMap((ref) =>
      this.index.resolve(ref, scope, (n) => !n.primitive && (aClassifier(n) || ofMetaclass('Property', 'Association', 'Package')(n))) ?? []);
  }

  private action(a: UmlAction, scope: string): LinkedAction {
    switch (a.metaclass) {
      case 'SendSignalAction':
      case 'AcceptEventAction': return defined({ ...a, signal: a.signal === undefined ? undefined : this.ref(a.signal, scope, aSignal) });
      case 'CallOperationAction': return { ...a, operation: this.ref(a.operation, scope, anOperation) };
      case 'ConditionalNode': return defined({
        ...a, then: (a.then ?? []).map((x) => this.action(x, scope)), else: a.else?.map((x) => this.action(x, scope)),
      });
      default: return a;
    }
  }

  private typed<T extends { type?: string }>(p: T, scope: string): Linked<T> {
    const { type, ...rest } = p;
    return type === undefined ? rest : { ...rest, type: this.ref(type, scope) };
  }

  private stereotypesOf(applied: AppliedStereotypes | undefined): string[] | undefined {
    const ids = this.stereotypes.of(applied);
    return ids.length > 0 ? ids : undefined;
  }
}

function describe({ element, metaclass, packagePath, owner, primitive }: Named): TypeRef {
  const nested = owner && owner.metaclass !== 'Package';
  return defined({ name: element.name ?? '', id: element.id, metaclass: primitive ? 'PrimitiveType' : metaclass, package: packagePath, owner: nested ? owner.element.name : undefined });
}

function defined<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}
