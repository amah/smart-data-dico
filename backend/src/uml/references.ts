/** Every name in a UML model that stands for another element: replacing them, moving a class, and who uses one. */
import { aClassifier, joinName, NameIndex, ofMetaclass, packageScope, type Named, type Wanted } from './names.js';
import { isSystemLink, linked, mapReferences } from './system.js';
import {
  isClassifier, isSystemElement, type PackagedElement, type UmlAction, type UmlAssociation, type UmlClassifier, type UmlConstraint, type UmlElement, type UmlModel,
  type UmlSystemElement,
} from './types.js';

/** `ref` as it is written in `scope`, and what it can stand for there. */
type Replace = (ref: string, scope: string, wanted: Wanted, by: UmlElement) => string;

const anInterface = ofMetaclass('Interface');
const anOperation = ofMetaclass('Operation');
const aSignal = ofMetaclass('Signal');
const anything: Wanted = () => true;

/**
 * A copy of the model with each reference replaced. `by` is the element of the
 * package, or of the model, that the reference is in.
 */
export function mapModelReferences(model: UmlModel, index: NameIndex, replace: Replace): UmlModel {
  const mapElement = <T extends UmlElement>(element: T, inScope: string): T => {
    const to = (ref: string, scope: string, wanted: Wanted) => replace(ref, scope, wanted, element);
    const list = (refs: string[] | undefined, scope: string, wanted: Wanted) => refs?.map((r) => to(r, scope, wanted));
    const typed = <P extends { type?: string }>(p: P, scope: string): P => (p.type === undefined ? p : { ...p, type: to(p.type, scope, aClassifier) });
    const rules = (all: UmlConstraint[] | undefined, scope: string) => all?.map((r) => clean({ ...r, constrainedElements: list(r.constrainedElements, scope, anything) }));
    const action = (a: UmlAction, scope: string): UmlAction => {
      if (a.metaclass === 'SendSignalAction' || a.metaclass === 'AcceptEventAction') return a.signal === undefined ? a : { ...a, signal: to(a.signal, scope, aSignal) };
      if (a.metaclass === 'CallOperationAction') return { ...a, operation: to(a.operation, scope, anOperation) };
      if (a.metaclass === 'ConditionalNode') return clean({ ...a, then: a.then?.map((x) => action(x, scope)), else: a.else?.map((x) => action(x, scope)) });
      return a;
    };
    const classifier = (c: UmlClassifier, scope: string): UmlClassifier => {
      const at = joinName(scope, c.name);
      return clean({
        ...c,
        generalizations: list(c.generalizations, scope, aClassifier),
        interfaceRealizations: list(c.interfaceRealizations, scope, anInterface),
        ownedAttributes: c.ownedAttributes?.map((a) => typed(a, at)),
        ownedOperations: c.ownedOperations?.map((o) => clean({
          ...o, ownedParameters: o.ownedParameters?.map((p) => typed(p, at)), method: o.method?.map((a) => action(a, at)),
        })),
        ownedBehaviors: c.ownedBehaviors?.map((m) => clean({ ...m, transitions: m.transitions?.map((t) => clean({ ...t, effect: list(t.effect, at, anOperation) })) })),
        ownedRules: rules(c.ownedRules, at),
        nestedClassifiers: c.nestedClassifiers?.map((n) => classifier(n, at)),
      });
    };
    const e = element as unknown as PackagedElement;
    let result: unknown;
    if (isSystemElement(e)) result = mapReferences(e as UmlSystemElement, (ref, wanted) => to(ref, inScope, wanted));
    else if ('memberEnds' in e) {
      const wanted = isSystemLink(e, inScope, index) ? linked(e as UmlAssociation) : aClassifier;
      result = { ...e, memberEnds: e.memberEnds.map((end) => (end.type === undefined ? end : { ...end, type: to(end.type, inScope, wanted) })) };
    } else if (e.metaclass === 'Package') result = clean({ ...e, elementImports: list(e.elementImports, inScope, aClassifier), ownedRules: rules(e.ownedRules, inScope) });
    else if (isClassifier(e)) result = classifier(e, inScope);
    else result = clean({ ...element, constrainedElements: list((element as UmlConstraint).constrainedElements, inScope, anything) });
    return result as T;
  };
  return clean({
    ...model,
    packagedElements: model.packagedElements.map((e) => mapElement(e, '')),
    ownedRules: model.ownedRules?.map((r) => mapElement(r, '')),
    packages: model.packages.map((p) => clean({
      ...p, packagedElements: p.packagedElements.map((e) => mapElement(e, packageScope(p.path))), ownedRules: p.ownedRules?.map((r) => mapElement(r, packageScope(p.path))),
    })),
  });
}

/** Keeps the keys in their order, without those that got no value. */
const clean = <T extends object>(o: T): T => {
  for (const [k, v] of Object.entries(o)) if (v === undefined) delete (o as Record<string, unknown>)[k];
  return o;
};

/**
 * The model with a class in another package, with all that is in it. Names that
 * led to it or to something inside it still do, and so do the names it uses.
 * The class and what refers to it must have an id.
 */
export function moveClassifier(model: UmlModel, id: string, to: string): UmlModel {
  const before = NameIndex.of(model);
  // What each name stands for, written behind it while things are elsewhere.
  const MARK = '\0';
  const marked = mapModelReferences(model, before, (ref, scope, wanted) => {
    const found = before.resolve(ref, scope, wanted);
    return found && !found.primitive && keyOf(found) ? `${ref}${MARK}${keyOf(found)}` : ref;
  });
  const from = marked.packages.find((p) => p.packagedElements.some((e) => e.id === id && isClassifier(e)));
  const target = marked.packages.find((p) => p.path === to);
  if (!from || !target) throw new Error(from ? `There is no package ${to}` : 'The class is no longer in the model');
  const moved = from.packagedElements.find((e) => e.id === id)!;
  const packages = marked.packages.map((p) => {
    if (p === from) return { ...p, packagedElements: p.packagedElements.filter((e) => e !== moved) };
    return p === target ? { ...p, packagedElements: [...p.packagedElements, moved] } : p;
  });
  const next = { ...marked, packages };
  const now = NameIndex.of(next);
  const byKey = new Map(now.all.map((n) => [keyOf(n), n]));
  // `isSystemLink` reads names, so it is asked about the model as it was.
  const kinds = new Map(model.packages.flatMap((p) => p.packagedElements.filter((e) => 'memberEnds' in e).map((e) => [e.id, isSystemLink(e, packageScope(p.path), before)])));
  return mapModelReferences(next, now, (ref, scope, wanted, by) => {
    const [name, key] = ref.split(MARK);
    const target = key === undefined ? undefined : byKey.get(key);
    if (!target) return name;
    const asked = 'memberEnds' in by ? (kinds.get(by.id) ? linked(by as UmlAssociation) : aClassifier) : wanted;
    // What it had to name with the package is next to it now.
    const isNear = by.id === id && name.startsWith(`${packageScope(to)}::`);
    return !isNear && now.resolve(name, scope, asked) === target ? name : now.refFor(target, scope, asked);
  });
}

/** What stays the same wherever an element is: its id or, as types inside a class may have none, its name in what has one. */
const keyOf = (n: Named): string | undefined => n.element.id ?? (n.owner && keyOf(n.owner) ? `${keyOf(n.owner)}::${n.metaclass} ${n.element.name}` : undefined);

/** `next` where names that no longer lead anywhere, after something they lead to got another name in `before`, use the new one. */
export function followNewNames(before: UmlModel, next: UmlModel): UmlModel {
  const [old, now] = [NameIndex.of(before), NameIndex.of(next)];
  const names = new Set(now.all.map((n) => n.qualified));
  if (old.all.every((n) => names.has(n.qualified))) return next;
  const byKey = new Map(now.all.map((n) => [keyOf(n), n]));
  return mapModelReferences(next, now, (ref, scope, wanted) => {
    if (now.resolve(ref, scope, wanted)) return ref;
    const found = old.resolve(ref, scope, wanted);
    const key = found && !found.primitive ? keyOf(found) : undefined;
    const target = key === undefined ? undefined : byKey.get(key);
    return target && wanted(target) ? now.refFor(target, scope, wanted) : ref;
  });
}

export interface Use {
  by: UmlElement;
  /** Whether something of this metaclass could be used in the same way. */
  accepts: (metaclass: string) => boolean;
}

/** A class and its supertype are of the same kind. */
const isOfOtherKind = (by: UmlElement, ref: string, metaclass: string): boolean => {
  const c = by as UmlClassifier;
  return isClassifier(c) && !!c.generalizations?.includes(ref) && c.metaclass !== metaclass;
};

/** Where other elements refer to this class, or to something inside it. */
export function usesOf(model: UmlModel, id: string): Use[] {
  const index = NameIndex.of(model);
  const isInside = (n: Named | undefined): boolean => !!n && (n.element.id === id || isInside(n.owner));
  const uses: Use[] = [];
  mapModelReferences(model, index, (ref, scope, wanted, by) => {
    const found = by.id === id ? undefined : index.resolve(ref, scope, wanted);
    if (found && isInside(found)) uses.push({ by, accepts: (metaclass) => found.element.id !== id || (wanted({ ...found, metaclass }) && !isOfOtherKind(by, ref, metaclass)) });
    return ref;
  });
  return uses;
}
