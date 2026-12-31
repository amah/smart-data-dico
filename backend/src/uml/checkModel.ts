/** Problems in a UML model: names that lead nowhere, stereotypes in the wrong place, tagged values nobody defined. */
import { parseMultiplicity } from '../models/umlStructure.js';
import { getMetaclass, isKindOf } from '../metamodel/umlCore.js';
import { profilesOf } from './definitions.js';
import { aClassifier, joinName, NameIndex, ofMetaclass, packageScope, type Wanted } from './names.js';
import { isSystemLink, linked, mapReferences, REFERENCES } from './system.js';
import {
  CLASSIFIERS, isClassifier, isSystemElement, type UmlAction, type UmlClassifier, type UmlConstraint, type UmlElement, type PackagedElement, type UmlModel, type UmlProperty, type UmlStateMachine,
  type UmlStereotype, type UmlSystemElement, type UmlVertex,
} from './types.js';

export interface Problem {
  severity: 'error' | 'warning';
  at: string;
  message: string;
  /** Id of the element it is in, when it has one. */
  element?: string;
}

/** Kept as they were found, so there is nothing to check in them. */
const OPEN = new Set(['dico::Preserved']);

const SAYS: Record<string, string> = {
  generalizations: 'specializes', subjects: 'is about', includes: 'includes', extends: 'extends', provided: 'provides', required: 'requires',
  realizations: 'is realized by', manifestations: 'contains', deployments: 'has deployed',
};

const KIND: Record<string, string> = { Class: 'a class', Interface: 'an interface', DataType: 'a data type', Enumeration: 'an enumeration' };

const ACTIONS = ['AddStructuralFeatureValueAction', 'SendSignalAction', 'AcceptEventAction', 'CallOperationAction', 'CallBehaviorAction', 'ConditionalNode', 'OpaqueAction'];

/** What each list of an element is for. Most say it themselves, so an item needn't repeat it. */
const LISTS: Record<string, readonly string[]> = {
  nestedClassifiers: CLASSIFIERS, ownedTypes: CLASSIFIERS, ownedAttributes: ['Property'], memberEnds: ['Property'], ownedOperations: ['Operation'],
  ownedParameters: ['Parameter'], ownedBehaviors: ['StateMachine'], subvertices: ['State', 'FinalState', 'Pseudostate'], transitions: ['Transition'],
  ownedRules: ['Constraint'], ownedComments: ['Comment'], ownedLiterals: ['EnumerationLiteral'], stereotypes: ['Stereotype'],
  method: ACTIONS, then: ACTIONS, else: ACTIONS,
};
/** The list an element belongs in. */
const HOME = new Map(['ownedAttributes', 'ownedOperations', 'ownedParameters', 'ownedBehaviors', 'subvertices', 'transitions', 'ownedRules', 'ownedComments',
  'ownedLiterals', 'stereotypes', 'method', 'nestedClassifiers'].flatMap((list) => LISTS[list].map((metaclass): [string, string] => [metaclass, list])));

function belongsElsewhere(metaclass: string, list: string): string {
  const home = HOME.get(metaclass) ?? (getMetaclass(metaclass) ? 'packagedElements' : undefined);
  const move = home ? `Move it to \`${home}\`${home === 'packagedElements' ? ' of a package' : ''}` : 'This format has no such element';
  return `is ${/^[AEIOU]/.test(metaclass) ? 'an' : 'a'} ${metaclass}, which doesn't belong in ${list}. ${move}`;
}

export function checkModel(model: UmlModel): Problem[] {
  const problems: Problem[] = [];
  const add = (severity: Problem['severity'], at: string, message: string) => {
    problems.push({ severity, at, message, ...(current?.id && { element: current.id }) });
  };
  /** What is being checked. */
  let current: UmlElement | undefined;
  const index = NameIndex.of(model);

  // ── Stereotypes and what they inherit
  const stereotypes = new Map<string, UmlStereotype>();
  for (const p of profilesOf(model)) {
    p.stereotypes.forEach((s) => {
      const key = `${p.name}::${s.name}`;
      if (stereotypes.has(key)) add('error', key, 'is defined twice');
      stereotypes.set(key, s);
    });
  }
  const resolved = new Map<string, { on: string; tags: Map<string, UmlProperty> }>();
  const definition = (key: string, path: string[] = []): { on: string; tags: Map<string, UmlProperty> } | undefined => {
    const s = stereotypes.get(key);
    if (!s) return undefined;
    if (path.includes(key)) { add('error', key, 'specializes itself'); return undefined; }
    if (resolved.has(key)) return resolved.get(key);
    const parents = (s.generalizations ?? []).map((g) => {
      const parentKey = g.includes('::') ? g : `${key.split('::')[0]}::${g}`;
      const parent = definition(parentKey, [...path, key]);
      if (!parent && !path.includes(parentKey)) add('error', key, `specializes ${g}, which doesn't exist`);
      return parent;
    });
    const on = s.extends ?? parents.find(Boolean)?.on ?? 'Element';
    if (!getMetaclass(on)) add('error', key, `extends '${on}', which is not a UML metaclass known here`);
    const result = { on, tags: new Map([...parents.flatMap((p) => [...(p?.tags ?? [])]), ...(s.ownedAttributes ?? []).map((a): [string, UmlProperty] => [a.name!, a])]) };
    resolved.set(key, result);
    return result;
  };
  stereotypes.forEach((_, key) => definition(key));

  const element = (e: UmlElement, metaclass: string, at: string) => {
    for (const [key, tags] of Object.entries(e.appliedStereotypes ?? {})) {
      if (OPEN.has(key)) continue;
      const def = definition(key);
      if (!def) { add('error', at, `has stereotype ${key}, which doesn't exist`); continue; }
      if (stereotypes.get(key)!.isAbstract) add('error', at, `has stereotype ${key}, which is abstract`);
      if (!isKindOf(metaclass, def.on)) add('error', at, `is a ${metaclass}, but stereotype ${key} is for ${def.on}`);
      for (const tag of Object.keys(tags ?? {})) if (!def.tags.has(tag)) add('warning', at, `sets ${key}.${tag}, which is not defined`);
      def.tags.forEach((tag, name) => {
        if (/^[1-9]/.test(tag.multiplicity ?? '1') && (tags ?? {})[name] === undefined) add('warning', at, `needs a value for ${key}.${name}`);
      });
    }
  };

  // ── Elements in a list that is for others
  /** They are left out of the other checks, which would take them for what the list is for. */
  const misplaced = new Set<unknown>();
  const lists = (owner: object, at: string): void => {
    for (const [key, items] of Object.entries(owner)) {
      if (!(key in LISTS) || !Array.isArray(items)) continue;
      items.forEach((item: unknown, i) => {
        if (!item || typeof item !== 'object') return;
        const { metaclass, name } = item as { metaclass?: string; name?: string };
        const here = joinName(at, name ?? `${key} ${i + 1}`);
        if (metaclass === undefined || LISTS[key].includes(metaclass)) return lists(item, here);
        misplaced.add(item);
        add('error', here, belongsElsewhere(metaclass, `\`${key}\``));
      });
    }
  };
  const inPlace = <T>(items: T[] | undefined): T[] => (items ?? []).filter((item) => !misplaced.has(item));

  // ── References
  const refers = (ref: string | undefined, scope: string, wanted: Wanted, at: string, what: string) => {
    if (ref !== undefined && !index.resolve(ref, scope, wanted)) add('error', at, `${what} '${ref}', which can't be found`);
  };
  const multiplicity = (m: string | undefined, at: string) => {
    if (m !== undefined && !parseMultiplicity(m)) add('error', at, `has multiplicity '${m}'. Use for example 1, *, 0..1 or 1..*`);
  };
  const property = (p: UmlProperty, scope: string, at: string) => {
    element(p, 'Property', at);
    multiplicity(p.multiplicity, at);
    refers(p.type, scope, aClassifier, at, 'has type');
  };
  const constraint = (r: UmlConstraint, scope: string, at: string) => {
    element(r, 'Constraint', at);
    r.constrainedElements?.forEach((ref) => refers(ref, scope, () => true, at, 'constrains'));
  };
  const anOperation = ofMetaclass('Operation');
  const aSignal = ofMetaclass('Signal');
  const action = (a: UmlAction, scope: string, at: string): void => {
    if (a.metaclass === 'SendSignalAction' || a.metaclass === 'AcceptEventAction') refers(a.signal, scope, aSignal, at, 'uses signal');
    if (a.metaclass === 'CallOperationAction') refers(a.operation, scope, anOperation, at, 'calls operation');
    if (a.metaclass === 'ConditionalNode') inPlace([...a.then, ...(a.else ?? [])]).forEach((x) => action(x, scope, at));
  };
  const machine = (m: UmlStateMachine, scope: string, at: string) => {
    element(m, 'StateMachine', at);
    const all = (list: UmlVertex[]): UmlVertex[] => inPlace(list).flatMap((v) => [v, ...all(v.subvertices ?? [])]);
    const vertices = new Map(all(m.subvertices ?? []).map((v) => [v.name, v]));
    vertices.forEach((v) => element(v, 'State', `${at}, state ${v.name}`));
    for (const t of inPlace(m.transitions)) {
      element(t, 'Transition', at);
      for (const end of [t.source, t.target]) if (!vertices.has(end)) add('error', at, `has a transition using state '${end}', which doesn't exist`);
      if (vertices.get(t.source)?.metaclass === 'FinalState') add('error', at, `has a transition leaving final state '${t.source}'`);
      t.effect?.forEach((ref) => refers(ref, scope, anOperation, at, 'calls operation'));
    }
  };
  const classifier = (c: UmlClassifier, scope: string) => {
    const at = joinName(scope, c.name);
    element(c, c.metaclass, at);
    c.generalizations?.forEach((g) => {
      refers(g, scope, aClassifier, at, 'specializes');
      // A shared type can be based on any other.
      const parent = scope ? index.resolve(g, scope, aClassifier) : undefined;
      if (parent && !parent.primitive && parent.metaclass !== c.metaclass) add('error', at, `specializes '${g}', but one is ${KIND[c.metaclass]} and the other ${KIND[parent.metaclass]}`);
    });
    c.interfaceRealizations?.forEach((g) => {
      refers(g, scope, ofMetaclass('Interface'), at, 'realizes');
      if (index.resolve(g, scope, ofMetaclass('Interface'))?.element === c) add('error', at, 'realizes itself');
    });
    if (c.ownedLiterals?.length && c.metaclass !== 'Enumeration') add('error', at, `has literals, but is ${KIND[c.metaclass]}. Only an enumeration can have them`);
    inPlace(c.ownedAttributes).forEach((a) => property(a, at, `${at}::${a.name}`));
    inPlace(c.ownedOperations).forEach((o) => {
      const here = `${at}::${o.name}()`;
      element(o, 'Operation', here);
      inPlace(o.ownedParameters).forEach((p) => {
        element(p, 'Parameter', here);
        multiplicity(p.multiplicity, here);
        refers(p.type, at, aClassifier, here, 'has a parameter of type');
      });
      inPlace(o.method).forEach((x) => action(x, at, here));
    });
    inPlace(c.ownedBehaviors).forEach((m) => machine(m, at, `${at}, state machine ${m.name}`));
    inPlace(c.ownedRules).forEach((r) => constraint(r, at, `${at}, constraint ${r.name ?? ''}`.trim()));
    inPlace(c.nestedClassifiers).forEach((n) => classifier(n, at));
  };

  const system = (e: UmlSystemElement, scope: string) => {
    const at = joinName(scope, e.name);
    element(e, e.metaclass, at);
    mapReferences(e, (ref, wanted, what) => refers(ref, scope, wanted, at, SAYS[what]));
    e.extends?.forEach((x) => {
      const extended = index.resolve(x.extendedCase, scope, ofMetaclass('UseCase'))?.element as UmlSystemElement | undefined;
      if (extended && x.extensionPoint && !extended.extensionPoints?.includes(x.extensionPoint)) add('error', at, `extends ${extended.name} at '${x.extensionPoint}', which isn't one of its extension points`);
    });
    // UML forbids both going round in a circle.
    for (const key of ['includes', 'generalizations'] as const) {
      const wanted = REFERENCES[e.metaclass][key];
      const seen = new Set<unknown>();
      const reaches = (from: UmlSystemElement, where: string): boolean => (from[key] ?? []).some((ref) => {
        const found = wanted && index.resolve(ref, where, wanted);
        if (!found || seen.has(found)) return false;
        seen.add(found);
        return found.element === e || reaches(found.element as UmlSystemElement, packageScope(found.packagePath!));
      });
      if (reaches(e, scope)) add('error', at, `${SAYS[key]} itself`);
    }
  };

  // ── The whole model
  model.packagedElements.forEach((t: PackagedElement) => {
    current = t;
    if (!isClassifier(t)) return add('error', t.name ?? t.metaclass, belongsElsewhere(t.metaclass, '`packagedElements` of the model'));
    lists(t, t.name);
    classifier(t, '');
  });
  current = undefined;
  lists({ ownedRules: model.ownedRules }, '');
  model.profiles.forEach((p) => lists(p, p.name));
  inPlace(model.ownedRules).forEach((r) => constraint(r, '', `constraint ${r.name}`));
  for (const p of model.packages) {
    const scope = packageScope(p.path);
    current = p;
    lists(p, scope);
    element(p, 'Package', scope);
    inPlace(p.ownedRules).forEach((r) => constraint(r, scope, `${scope}, constraint ${r.name}`));
    for (const e of p.packagedElements) {
      current = e;
      lists(e, joinName(scope, e.name ?? e.id ?? e.metaclass));
      if ('memberEnds' in e && isSystemLink(e, scope, index)) {
        const at = `${scope}, ${e.metaclass === 'Association' ? 'association' : 'communication path'} ${e.name ?? e.id}`;
        element(e, e.metaclass, at);
        e.memberEnds.forEach((end) => { multiplicity(end.multiplicity, at); refers(end.type, scope, linked(e), at, 'links'); });
      } else if ('memberEnds' in e) {
        const at = `${scope}, association ${e.name ?? e.id}`;
        element(e, 'Association', at);
        inPlace(e.memberEnds).forEach((end) => property(end, scope, at));
        if (e.memberEnds.filter((x) => x.aggregation && x.aggregation !== 'none').length > 1) add('error', at, 'has two wholes. Only one end can have an aggregation');
      } else if (e.metaclass === 'Package') {
        const at = joinName(scope, e.name);
        element(e, 'Package', at);
        e.elementImports?.forEach((r) => refers(r, scope, aClassifier, at, 'imports'));
        inPlace(e.ownedRules).forEach((r) => constraint(r, scope, `${at}, constraint ${r.name}`));
      } else if (isSystemElement(e)) system(e, scope);
      else classifier(e, scope);
    }
  }

  const names = new Map<string, { count: number; first: UmlElement }>();
  const ids = new Map<string, string>();
  for (const n of index.all) {
    if (n.metaclass !== 'View' && n.qualified) {
      const kind = n.metaclass === 'Property' || n.metaclass === 'Operation' || n.metaclass === 'Package' || isSystemElement(n) ? n.metaclass : 'type';
      const key = `${kind} ${n.qualified}`;
      const same = names.get(key);
      names.set(key, { count: (same?.count ?? 0) + 1, first: same?.first ?? n.element });
    }
    const id = n.element.id;
    if (!id) continue;
    current = n.element;
    const other = ids.get(id);
    const own = n.qualified || `${n.metaclass} ${id}`;
    if (other !== undefined) add('error', own, `has the same id as ${other}`);
    else ids.set(id, own);
  }
  names.forEach(({ count, first }, key) => { current = first; if (count > 1) add('error', key.slice(key.indexOf(' ') + 1), 'is defined more than once'); });
  return problems;
}
