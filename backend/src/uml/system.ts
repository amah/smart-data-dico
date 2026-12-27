/**
 * The elements around the classes: actors and use cases, components, and what
 * they are deployed on. The earlier dictionary format has no room for them, so
 * they are read and edited here instead of through its view (`project.ts`).
 */
import { aClassifier, NameIndex, ofMetaclass, packageScope, type Wanted } from './names.js';
import { isSystemElement, type PackagedElement, type SystemMetaclass, type UmlAssociation, type UmlModel, type UmlSystemElement } from './types.js';

export const NODES: readonly SystemMetaclass[] = ['Node', 'Device', 'ExecutionEnvironment'];

type ListKey = 'generalizations' | 'subjects' | 'includes' | 'provided' | 'required' | 'realizations' | 'manifestations' | 'deployments';

const inNode = { deployments: ofMetaclass('Artifact') };
/** What each list of names in an element can refer to. `extends` is the only one with more in it than a name. */
export const REFERENCES: Record<SystemMetaclass, Partial<Record<ListKey, Wanted>>> = {
  Actor: { generalizations: ofMetaclass('Actor') },
  UseCase: { generalizations: ofMetaclass('UseCase'), subjects: ofMetaclass('Component'), includes: ofMetaclass('UseCase') },
  Component: { provided: ofMetaclass('Interface'), required: ofMetaclass('Interface'), realizations: aClassifier },
  Artifact: { manifestations: ofMetaclass('Component') },
  Node: inNode, Device: inNode, ExecutionEnvironment: inNode,
};
/** The other properties of each. */
export const PLAIN_KEYS: Record<SystemMetaclass, readonly string[]> = {
  Actor: ['isAbstract'], UseCase: ['isAbstract', 'extensionPoints'], Component: [], Artifact: [], Node: [], Device: [], ExecutionEnvironment: [],
};

const aUseCase = ofMetaclass('UseCase');
const LINKED: Record<UmlAssociation['metaclass'], Wanted> = { Association: ofMetaclass('Actor', 'UseCase'), CommunicationPath: ofMetaclass(...NODES) };

/** A link between nodes, or of an actor with a use case, rather than an association of classes. */
export function isSystemLink(e: PackagedElement, scope: string, index: NameIndex): boolean {
  if (!('memberEnds' in e)) return false;
  if (e.metaclass === 'CommunicationPath') return true;
  const leadsTo = (wanted: Wanted) => e.memberEnds.map((end) => end.type !== undefined && !!index.resolve(end.type, scope, wanted));
  // An actor often has the name of a class: it is the use case that tells.
  return !leadsTo(aClassifier).every(Boolean) && leadsTo(aUseCase).some(Boolean);
}

/** What an end of such a link can lead to. */
export const linked = (link: UmlAssociation): Wanted => LINKED[link.metaclass];

/** A copy of the element with every name in it replaced. */
export function mapReferences<R>(e: UmlSystemElement, to: (ref: string, wanted: Wanted, what: string) => R): Record<string, unknown> {
  const result: Record<string, unknown> = { ...e };
  for (const [key, wanted] of Object.entries(REFERENCES[e.metaclass])) {
    const names = e[key as ListKey];
    if (names) result[key] = names.map((ref) => to(ref, wanted, key));
  }
  if (e.extends) result.extends = e.extends.map((x) => ({ ...x, extendedCase: to(x.extendedCase, aUseCase, 'extends') }));
  return result;
}

/** `model` with the names in these elements written as they are in `next`, after something was renamed or moved. */
export function followRenames(before: UmlModel, next: UmlModel): UmlModel {
  const has = next.packages.some((p) => p.packagedElements.some((e) => isSystemElement(e) || e.metaclass === 'CommunicationPath'));
  if (!has) return next;
  const [old, now] = [NameIndex.of(before), NameIndex.of(next)];
  const follow = (scope: string) => (ref: string, wanted: Wanted): string => {
    const id = ref.startsWith('#') ? ref.slice(1) : old.resolve(ref, scope, wanted)?.element.id;
    if (id === undefined || now.resolve(ref, scope, wanted)?.element.id === id) return ref.startsWith('#') ? now.refForId(ref.slice(1), scope, wanted) : ref;
    return now.refForId(id, scope, wanted);
  };
  return {
    ...next,
    packages: next.packages.map((p) => {
      const scope = packageScope(p.path);
      const name = follow(scope);
      return {
        ...p,
        packagedElements: p.packagedElements.map((e): PackagedElement => {
          if (isSystemElement(e)) return mapReferences(e, name) as unknown as UmlSystemElement;
          if (!isSystemLink(e, scope, old) && !isSystemLink(e, scope, now)) return e;
          const ends = (e as UmlAssociation).memberEnds.map((end) => (end.type === undefined ? end : { ...end, type: name(end.type, linked(e as UmlAssociation)) }));
          return { ...(e as UmlAssociation), memberEnds: ends as UmlAssociation['memberEnds'] };
        }),
      };
    }),
  };
}

/** The file of a package an element shares with others of its kind; none for those with a file of their own. */
export function sharedFile(e: { metaclass?: string }): string | undefined {
  switch (e.metaclass) {
    case 'Association': return 'associations';
    case 'Signal': return 'signals';
    case 'Actor': case 'UseCase': return 'use-cases';
    case 'Component': return 'components';
    case 'Artifact': case 'Node': case 'Device': case 'ExecutionEnvironment': case 'CommunicationPath': return 'deployment';
    default: return undefined;
  }
}
