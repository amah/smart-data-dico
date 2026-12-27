/** The words for actors, use cases, components and nodes, and how they hang together. */
import type { NamedElement, SystemElement, SystemListKey, SystemMetaclass, SystemModel } from '../types/system';
import type { SystemView } from './areas';

export const VIEW_OF: Record<SystemMetaclass, SystemView> = {
  Actor: 'use-case', UseCase: 'use-case', Component: 'component', Artifact: 'deployment', Node: 'deployment', Device: 'deployment', ExecutionEnvironment: 'deployment',
};
export const NODES: SystemMetaclass[] = ['Node', 'Device', 'ExecutionEnvironment'];
export const isNode = (metaclass: SystemMetaclass): boolean => NODES.includes(metaclass);

export const KIND_LABEL: Record<SystemMetaclass, string> = {
  Actor: 'Actor', UseCase: 'Use case', Component: 'Component', Artifact: 'Artifact', Node: 'Node', Device: 'Device', ExecutionEnvironment: 'Execution environment',
};

export const VIEWS: Record<SystemView, { title: string; many: string; kinds: SystemMetaclass[]; what: string }> = {
  'use-case': { title: 'Use cases', many: 'use cases', kinds: ['UseCase', 'Actor'], what: 'Use cases say what the system does for whom. Add an actor, then what they want to do.' },
  component: { title: 'Components', many: 'components', kinds: ['Component'], what: 'Components are the parts of the system, with the interfaces they provide and need.' },
  deployment: { title: 'Deployment', many: 'nodes and artifacts', kinds: ['Node', 'Artifact'], what: 'Nodes are the machines and servers, artifacts what is installed on them.' },
};

/** The lists each kind has, in the order they are shown, and what can be chosen for them. */
export const LISTS: Record<SystemMetaclass, Array<{ key: SystemListKey; label: string; from: SystemMetaclass | 'Interface' | 'Class' }>> = {
  Actor: [{ key: 'generalizations', label: 'Specializes', from: 'Actor' }],
  UseCase: [
    { key: 'subjects', label: 'System it belongs to', from: 'Component' },
    { key: 'includes', label: 'Includes', from: 'UseCase' },
    { key: 'generalizations', label: 'Specializes', from: 'UseCase' },
  ],
  Component: [
    { key: 'provided', label: 'Provides', from: 'Interface' },
    { key: 'required', label: 'Needs', from: 'Interface' },
    { key: 'realizations', label: 'Implemented by', from: 'Class' },
  ],
  Artifact: [{ key: 'manifestations', label: 'Contains', from: 'Component' }],
  Node: [{ key: 'deployments', label: 'Installed on it', from: 'Artifact' }],
  Device: [{ key: 'deployments', label: 'Installed on it', from: 'Artifact' }],
  ExecutionEnvironment: [{ key: 'deployments', label: 'Installed on it', from: 'Artifact' }],
};

/** What an element can be linked to, if anything. */
export function linksOf(metaclass: SystemMetaclass): { label: string; from: SystemMetaclass } | undefined {
  if (metaclass === 'Actor') return { label: 'Takes part in', from: 'UseCase' };
  if (metaclass === 'UseCase') return { label: 'Actors', from: 'Actor' };
  return isNode(metaclass) ? { label: 'Connected to', from: 'Node' } : undefined;
}

export function choicesFor(model: SystemModel, from: SystemMetaclass | 'Interface' | 'Class'): NamedElement[] {
  if (from === 'Interface') return model.interfaces;
  if (from === 'Class') return model.classes;
  return model.elements.filter((e) => (isNode(from) ? isNode(e.metaclass) : e.metaclass === from));
}

/** Ids at the other end of the links of an element. */
export const linkedTo = (model: SystemModel, id: string): string[] => model.links.flatMap(({ memberEnds: [a, b] }) =>
  (a.type?.id === id ? [b.type?.id] : b.type?.id === id ? [a.type?.id] : []).filter((x): x is string => !!x));

const BACKWARDS: Record<SystemListKey | 'extends', string> = {
  generalizations: 'Specialized by', subjects: 'Use cases', includes: 'Included by', extends: 'Extended by', provided: '', required: '', realizations: '',
  manifestations: 'Packaged in', deployments: 'Installed on',
};

/** What refers to an element, by how it does. */
export function usersOf(model: SystemModel, id: string): Array<{ label: string; elements: SystemElement[] }> {
  const groups = new Map<string, SystemElement[]>();
  const add = (label: string, e: SystemElement) => groups.set(label, [...(groups.get(label) ?? []), e]);
  for (const e of model.elements) {
    for (const { key } of LISTS[e.metaclass]) if (e[key]?.some((r) => r.id === id)) add(BACKWARDS[key], e);
    if (e.extends?.some((x) => x.extendedCase.id === id)) add(BACKWARDS.extends, e);
  }
  return [...groups].map(([label, elements]) => ({ label, elements }));
}
